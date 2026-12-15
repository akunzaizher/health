import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useModalBackLayer } from '../utils/modalBackStack';
import {
  SHEET_DRAG_ACTIVATE_DY,
  computeSheetDragOffset,
  computeSheetExitDurationMs,
  getSheetDismissLineOffset,
  shouldCommitPullDownClose,
} from '../utils/sheetGestureMath';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';

interface GestureSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** 层级 className，例如 z-50 / z-[60] */
  zIndexClass?: string;
  /** 抽屉容器 className（不含进场动画，由本组件统一注入） */
  sheetClassName: string;
  /**
   * 下拉收回模式：
   * - 'drawer'：移动端显示极简抓手条，仅在抓手条/固定顶栏/非滚动静态区响应下拉收回；内部列表/滚动容器无论是否处于顶部一律保持自身弹性滚动；宽屏 >=640px 自动隐藏抓手条且禁用下拉拖拽
   * - 'none'：滚轮 / 滑块 / 键盘 / 轻量浮卡，不渲染抓手条也不启用垂直下拉拖拽
   */
  pullToDismiss?: 'drawer' | 'none';
  /** @deprecated 保留以兼容旧引用，推荐直接使用 pullToDismiss */
  dragArea?: 'handle' | 'sheet';
  /** 轻点外部蒙层是否关闭（默认 true） */
  closeOnBackdrop?: boolean;
  /**
   * 脏表单保护：
   * - false（默认）：轻点外部蒙层平滑退场关闭；
   * - true：轻点外部蒙层不关闭不丢数据，触发轻柔微弹提示（nudge）。
   */
  hasUnsavedChanges?: boolean;
  /** 可选：向调用方暴露带统一退场动画的关闭函数（用于自定义多层返回栈或取消按钮） */
  dismissRef?: React.MutableRefObject<(() => void) | null>;
  /** 是否通过 createPortal 挂载至 #app-modal-root */
  usePortal?: boolean;
  /** 是否自动向全局系统返回栈注册关闭层（默认 true） */
  registerBackLayer?: boolean;
  backLayerKey?: string;
  /** 可选抓手条上方额外边距 class */
  grabberClassName?: string;
  /** 面板区域点击回调 */
  onSheetClick?: React.MouseEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

const DESKTOP_CENTERED_MIN_WIDTH = 640;

function isDesktopCenteredViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= DESKTOP_CENTERED_MIN_WIDTH;
}

/**
 * 检测当前是否存在可见的应用内置键盘或已聚焦的系统文本输入键盘。
 * 有键盘出现时禁止抽屉拖拽与收回，避免打字或滑动误关闭页面。
 */
export function isAnyKeyboardOpen(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('[data-app-ime-open="true"]')) return true;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  if (active.isContentEditable) return true;
  const tag = active.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((active as HTMLInputElement).type || 'text').toLowerCase();
    return ![
      'checkbox',
      'radio',
      'range',
      'button',
      'submit',
      'reset',
      'file',
      'color',
      'hidden',
    ].includes(type);
  }
  return false;
}

function isDragExcludedTarget(target: HTMLElement | null): boolean {
  if (!target) return true;
  return Boolean(
    target.closest('input, textarea, select, [role="slider"], [data-no-sheet-drag="true"]')
  );
}

function isInsideScrollableListBody(
  target: HTMLElement | null,
  boundary: HTMLElement
): boolean {
  let node: HTMLElement | null = target;
  while (node && node !== boundary) {
    if (node.dataset?.sheetScrollBody === 'true') return true;
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * 全局统一零关闭按钮浮层容器：
 * - 上方保持清晰轻暗背板无模糊，面板本体高遮蔽底板杜绝透字重叠；
 * - 轻点外部蒙层平滑收回（脏表单触发轻柔微弹提示不丢数据）；
 * - 抽屉模式仅在顶部抓手条与固定顶栏区响应下拉收回（含快甩速度判定），内部列表/滚动区无论是否处于顶部一律只触发自身弹性滚动，绝不误触收回页面；
 * - 一级弹窗禁止水平右滑关闭（仅保留内部二级子页通过 useSwipeRightBack 右滑退回上一级）；
 * - 统一收口所有退出路径（点蒙层 / 下拉 / 系统返回 / Esc）的 165–260ms 丝滑退场动画。
 */
export const GestureSheet: React.FC<GestureSheetProps> = ({
  isOpen,
  onClose,
  zIndexClass = 'z-50',
  sheetClassName,
  pullToDismiss,
  dragArea,
  closeOnBackdrop = true,
  hasUnsavedChanges = false,
  dismissRef,
  usePortal = false,
  registerBackLayer = true,
  backLayerKey,
  grabberClassName = '',
  onSheetClick,
  children,
}) => {
  void dragArea;
  const resolvedPullMode: 'drawer' | 'none' = pullToDismiss ?? 'drawer';

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closeOnBackdropRef = useRef(closeOnBackdrop);
  closeOnBackdropRef.current = closeOnBackdrop;

  const hasUnsavedRef = useRef(hasUnsavedChanges);
  hasUnsavedRef.current = hasUnsavedChanges;

  const closingRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);
  const suppressBackdropClickUntilRef = useRef(0);
  const backdropPointerDownRef = useRef(false);

  const clearExitTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = null;
    }
  }, []);

  const triggerDirtyNudge = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet || closingRef.current) return;
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = null;
    }
    sheet.classList.remove('vl-sheet-enter', 'vl-sheet-nudge');
    sheet.style.animation = '';
    void sheet.offsetWidth;
    sheet.classList.add('vl-sheet-nudge');
    nudgeTimerRef.current = window.setTimeout(() => {
      nudgeTimerRef.current = null;
      sheet.classList.remove('vl-sheet-nudge');
    }, 280);
  }, []);

  const commitAnimatedClose = useCallback(
    (direction: 'down' | 'fade', releaseVelocity = 0, fromOffset = 0) => {
      if (closingRef.current) return;
      closingRef.current = true;
      clearExitTimers();

      const sheet = sheetRef.current;
      const backdrop = backdropRef.current;
      if (!sheet) {
        closingRef.current = false;
        onCloseRef.current();
        return;
      }

      delete sheet.dataset.sheetDragging;
      sheet.classList.remove('vl-sheet-enter', 'vl-sheet-nudge');
      sheet.style.animation = 'none';
      if (backdrop) {
        backdrop.style.animation = 'none';
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        closingRef.current = false;
        onCloseRef.current();
        return;
      }

      const rect = sheet.getBoundingClientRect();
      const effectiveDir =
        direction === 'down' && isDesktopCenteredViewport() ? 'fade' : direction;

      void sheet.offsetHeight;

      if (effectiveDir === 'fade') {
        const durMs = 165;
        sheet.style.willChange = 'transform, opacity';
        sheet.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durMs}ms ease-out`;
        sheet.style.transform = 'scale(0.95)';
        sheet.style.opacity = '0';
        if (backdrop) {
          backdrop.style.transition = `opacity ${durMs}ms ease-out`;
          backdrop.style.opacity = '0';
        }
        exitTimerRef.current = window.setTimeout(() => {
          exitTimerRef.current = null;
          closingRef.current = false;
          onCloseRef.current();
        }, durMs);
        return;
      }

      // 向下丝滑收回
      const liveH = rect.height || 420;
      const exitY = Math.max(liveH + 48, fromOffset + 220);
      const remaining = Math.max(120, exitY - Math.max(0, fromOffset));
      const durMs = computeSheetExitDurationMs(remaining, releaseVelocity);

      sheet.style.willChange = 'transform, opacity';
      sheet.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(durMs * 0.85)}ms ease-out`;
      sheet.style.transform = `translate3d(0, ${exitY.toFixed(0)}px, 0)`;
      sheet.style.opacity = '0.92';
      if (backdrop) {
        backdrop.style.transition = `opacity ${durMs}ms ease-out`;
        backdrop.style.opacity = '0';
      }
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        closingRef.current = false;
        onCloseRef.current();
      }, durMs);
    },
    [clearExitTimers]
  );

  const requestAnimatedClose = useCallback(() => {
    commitAnimatedClose(isDesktopCenteredViewport() ? 'fade' : 'down', 0.35, 0);
  }, [commitAnimatedClose]);

  useEffect(() => {
    if (!dismissRef) return;
    dismissRef.current = isOpen ? requestAnimatedClose : null;
    return () => {
      if (dismissRef.current === requestAnimatedClose) {
        dismissRef.current = null;
      }
    };
  }, [dismissRef, isOpen, requestAnimatedClose]);

  useEffect(() => {
    if (!isOpen) {
      closingRef.current = false;
      clearExitTimers();
    }
    return () => {
      clearExitTimers();
      closingRef.current = false;
    };
  }, [isOpen, clearExitTimers]);

  useModalBackLayer(isOpen && registerBackLayer, requestAnimatedClose, backLayerKey);

  useEffect(() => {
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (!isOpen || !sheet || resolvedPullMode !== 'drawer') return;

    let isTouchActive = false;
    let startX = 0;
    let startY = 0;
    let startTs = 0;
    let dragAnchorY = 0;
    let lastY = 0;
    let lastTs = 0;
    let velocityY = 0;
    let sheetHeight = 480;
    let dismissLinePx = getSheetDismissLineOffset(sheetHeight);
    let mode: 'idle' | 'pending' | 'dragging-down' | 'blocked' = 'idle';
    let activeTouchId: number | null = null;
    let currentOffsetY = 0;
    let rafId: number | null = null;
    let settleTimer: number | null = null;
    let suppressClickUntil = 0;

    const cancelPending = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const clearStyles = () => {
      delete sheet.dataset.sheetDragging;
      sheet.style.transition = '';
      sheet.style.transform = '';
      sheet.style.opacity = '';
      sheet.style.willChange = 'auto';
      if (backdrop) {
        backdrop.style.transition = '';
        backdrop.style.opacity = '';
      }
    };

    const stopEntranceAnimation = () => {
      sheet.classList.remove('vl-sheet-enter', 'vl-sheet-nudge');
      sheet.style.animation = 'none';
      if (backdrop) {
        backdrop.style.animation = 'none';
      }
    };

    const applyPullDown = (offset: number) => {
      stopEntranceAnimation();
      sheet.style.willChange = 'transform';
      sheet.style.transition = 'none';
      sheet.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      if (backdrop) {
        backdrop.style.transition = 'none';
        const ratio = Math.min(1, offset / Math.max(120, dismissLinePx * 2.2));
        backdrop.style.opacity = (1 - ratio * 0.68).toFixed(3);
      }
    };

    const snapBack = () => {
      stopEntranceAnimation();
      sheet.style.willChange = 'transform, opacity';
      sheet.style.transition =
        'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out';
      sheet.style.transform = 'translate3d(0, 0, 0)';
      sheet.style.opacity = '1';
      if (backdrop) {
        backdrop.style.transition = 'opacity 220ms ease-out';
        backdrop.style.opacity = '1';
      }
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        clearStyles();
      }, 250);
    };

    const onTouchStart = (e: TouchEvent) => {
      // 主指正在拖拽抽屉时忽略新增副指，防止误把 isTouchActive 清零导致抽屉悬空定格
      if (activeTouchId !== null) return;
      if (
        closingRef.current ||
        e.touches.length !== 1 ||
        isAnyKeyboardOpen() ||
        isDesktopCenteredViewport()
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (isDragExcludedTarget(target)) {
        isTouchActive = false;
        mode = 'idle';
        return;
      }

      const touch = e.touches[0];
      const inGrabber = Boolean(target?.closest('[data-sheet-grabber="true"]'));
      const inDragZone = Boolean(target?.closest('[data-sheet-drag-zone="true"]'));

      // 全局严格隔离列表/滚动区：凡落在列表或滚动容器内（即使已在最顶部或仅数条内容），永不触发抽屉下拉收回，保证纯正列表弹性滚动
      const inScrollList = !inGrabber && !inDragZone && isInsideScrollableListBody(target, sheet);
      if (inScrollList) {
        isTouchActive = false;
        mode = 'idle';
        return;
      }

      cancelPending();
      clearStyles();

      activeTouchId = touch.identifier;
      isTouchActive = true;
      startX = touch.clientX;
      startY = touch.clientY;
      startTs = performance.now();
      dragAnchorY = touch.clientY;
      lastY = touch.clientY;
      lastTs = startTs;
      velocityY = 0;
      currentOffsetY = 0;
      const rect = sheet.getBoundingClientRect();
      sheetHeight = rect.height || sheet.clientHeight || 480;
      dismissLinePx = getSheetDismissLineOffset(sheetHeight);
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isTouchActive || activeTouchId === null || closingRef.current) return;
      if (isAnyKeyboardOpen()) {
        onTouchCancel();
        return;
      }
      if (mode === 'idle' || mode === 'blocked') return;

      const touch = findTouchById(e.touches, activeTouchId);
      if (!touch) {
        if (e.touches.length === 0) onTouchCancel();
        return;
      }
      const clientX = touch.clientX;
      const clientY = touch.clientY;
      const dx = clientX - startX;
      const dy = clientY - startY;

      if (mode === 'pending') {
        if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
          mode = 'blocked';
          return;
        }
        if (dy < -SHEET_DRAG_ACTIVATE_DY && Math.abs(dy) >= Math.abs(dx)) {
          mode = 'blocked';
          return;
        }

        if (dy > SHEET_DRAG_ACTIVATE_DY && dy > Math.abs(dx) * 1.2) {
          mode = 'dragging-down';
          dragAnchorY = startY + SHEET_DRAG_ACTIVATE_DY;
          sheet.dataset.sheetDragging = 'true';
          stopEntranceAnimation();
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();

      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      const instVelY = (clientY - lastY) / dt;
      velocityY = velocityY * 0.45 + instVelY * 0.55;
      lastY = clientY;
      lastTs = now;

      if (clientY < dragAnchorY) {
        dragAnchorY = clientY;
      }
      currentOffsetY = computeSheetDragOffset(clientY - dragAnchorY);

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'dragging-down') {
            applyPullDown(currentOffsetY);
          }
        });
      }
    };

    const onTouchCancel = () => {
      activeTouchId = null;
      if (!isTouchActive && mode !== 'dragging-down') return;
      isTouchActive = false;
      const finishedMode = mode;
      mode = 'idle';
      delete sheet.dataset.sheetDragging;
      if (closingRef.current) return;
      if (finishedMode === 'dragging-down') {
        cancelPending();
        snapBack();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      activeTouchId = null;
      if (!isTouchActive) return;
      isTouchActive = false;
      const finishedMode = mode;
      mode = 'idle';
      delete sheet.dataset.sheetDragging;

      if (closingRef.current || finishedMode !== 'dragging-down') return;

      const now = performance.now();
      suppressClickUntil = now + 280;
      suppressBackdropClickUntilRef.current = now + 320;
      cancelPending();

      const totalDt = Math.max(16, (lastTs > startTs ? lastTs : now) - startTs);
      const recentVelY = now - lastTs < 95 ? velocityY : 0;
      const avgVelY = (lastY - startY) / totalDt;
      const effectiveVelY = Math.max(recentVelY, avgVelY);

      if (
        !isAnyKeyboardOpen() &&
        shouldCommitPullDownClose({
          offsetY: currentOffsetY,
          velocityY: effectiveVelY,
          sheetHeight,
        })
      ) {
        commitAnimatedClose('down', effectiveVelY, currentOffsetY);
      } else {
        snapBack();
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'dragging-down') {
        onTouchCancel();
      }
    });

    // 使用捕获阶段监听 touch，确保在滚动区顶部静止态下拉时优先于子级 ElasticScrollView 无缝接管
    sheet.addEventListener('click', onClickCapture, true);
    sheet.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    sheet.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    sheet.addEventListener('touchcancel', onTouchCancel, { passive: true, capture: true });

    return () => {
      detachInterrupt();
      cancelPending();
      clearStyles();
      sheet.removeEventListener('click', onClickCapture, true);
      sheet.removeEventListener('touchstart', onTouchStart, true);
      sheet.removeEventListener('touchmove', onTouchMove, true);
      sheet.removeEventListener('touchend', onTouchEnd, true);
      sheet.removeEventListener('touchcancel', onTouchCancel, true);
    };
  }, [isOpen, resolvedPullMode, commitAnimatedClose]);

  if (!isOpen) return null;

  const handleBackdropPointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    backdropPointerDownRef.current = e.target === backdropRef.current;
  };

  const handleBackdropClick: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (e.target !== backdropRef.current) return;
    if (!backdropPointerDownRef.current) return;
    backdropPointerDownRef.current = false;
    if (closingRef.current) return;
    if (performance.now() < suppressBackdropClickUntilRef.current) return;
    if (!closeOnBackdropRef.current) return;

    if (hasUnsavedRef.current) {
      triggerDirtyNudge();
      return;
    }

    commitAnimatedClose(isDesktopCenteredViewport() ? 'fade' : 'down', 0.35, 0);
  };

  const node = (
    <div
      ref={backdropRef}
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
      className={`fixed inset-0 ${zIndexClass} overflow-hidden t-modal-backdrop vl-backdrop-enter flex items-end sm:items-center justify-center`}
    >
      <div
        ref={sheetRef}
        data-gesture-sheet-root="true"
        className={`${sheetClassName} vl-sheet-enter`}
        onClick={onSheetClick}
      >
        {resolvedPullMode === 'drawer' && (
          /* 移动端抽屉抓手横条（宽屏居中态自动隐藏横条并保持顶部呼吸留白） */
          <div
            data-sheet-drag-zone="true"
            data-sheet-grabber="true"
            className={`w-full pt-2.5 pb-1.5 sm:pt-3 sm:pb-0 flex items-center justify-center shrink-0 select-none touch-none ${grabberClassName}`}
          >
            <span
              className="sm:hidden w-10 h-1 rounded-full block transition-opacity"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-text-secondary) 32%, transparent)',
              }}
            />
          </div>
        )}
        {children}
      </div>
    </div>
  );

  if (usePortal) {
    const portalRoot = document.getElementById('app-modal-root') ?? document.body;
    return createPortal(node, portalRoot);
  }
  return node;
};

interface GestureDialogProps {
  isOpen: boolean;
  onCancel: () => void;
  zIndexClass?: string;
  dialogClassName?: string;
  backLayerKey?: string;
  children: React.ReactNode;
}

/**
 * 全局统一居中确认弹框（高危阻断态，蒙层点击不关闭防误操作）：
 * - 接入系统返回键与桌面 Esc 键，统一带柔和缩放淡出动效。
 */
export const GestureDialog: React.FC<GestureDialogProps> = ({
  isOpen,
  onCancel,
  zIndexClass = 'z-[70]',
  dialogClassName = 'w-full max-w-[332px] rounded-3xl t-modal-glass p-5 space-y-4 shadow-2xl',
  backLayerKey,
  children,
}) => {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const closingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const animatedCancel = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const dialog = dialogRef.current;
    const backdrop = backdropRef.current;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!dialog || prefersReduced) {
      closingRef.current = false;
      onCancelRef.current();
      return;
    }
    const durMs = 150;
    dialog.style.animation = 'none';
    dialog.style.willChange = 'transform, opacity';
    dialog.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durMs}ms ease-out`;
    dialog.style.transform = 'scale(0.94)';
    dialog.style.opacity = '0';
    if (backdrop) {
      backdrop.style.animation = 'none';
      backdrop.style.transition = `opacity ${durMs}ms ease-out`;
      backdrop.style.opacity = '0';
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      closingRef.current = false;
      onCancelRef.current();
    }, durMs);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      closingRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      closingRef.current = false;
    };
  }, [isOpen]);

  useModalBackLayer(isOpen, animatedCancel, backLayerKey);

  if (!isOpen) return null;

  const portalRoot = document.getElementById('app-modal-root') ?? document.body;
  return createPortal(
    <div
      ref={backdropRef}
      className={`fixed inset-0 ${zIndexClass} t-modal-backdrop vl-backdrop-enter flex items-center justify-center p-5`}
    >
      <div ref={dialogRef} data-gesture-dialog-root="true" className={`${dialogClassName} vl-dialog-enter`}>
        {children}
      </div>
    </div>,
    portalRoot
  );
};
