import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useModalBackLayer } from '../utils/modalBackStack';
import {
  SHEET_DRAG_ACTIVATE_DY,
  computeSheetDragOffset,
  computeSheetExitDurationMs,
  getSheetDismissLineOffset,
  isValidBackdropTap,
  shouldCommitPullDownClose,
} from '../utils/sheetGestureMath';
import {
  attachGestureInterruptGuards,
  findTouchById,
  installBackdropGhostClickShield,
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
  const enterSheetAnimRef = useRef<Animation | null>(null);
  const enterBackdropAnimRef = useRef<Animation | null>(null);
  const nudgeAnimRef = useRef<Animation | null>(null);
  const activeSheetAnimRef = useRef<Animation | null>(null);
  const activeBackdropAnimRef = useRef<Animation | null>(null);
  const suppressBackdropClickUntilRef = useRef(0);
  const backdropPointerDownRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const backdropTouchRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    touchId: number | null;
  }>({
    active: false,
    x: 0,
    y: 0,
    touchId: null,
  });

  const cancelEntranceAnimations = useCallback(() => {
    if (enterSheetAnimRef.current) {
      enterSheetAnimRef.current.cancel();
      enterSheetAnimRef.current = null;
    }
    if (enterBackdropAnimRef.current) {
      enterBackdropAnimRef.current.cancel();
      enterBackdropAnimRef.current = null;
    }
  }, []);

  const clearExitTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = null;
    }
    if (nudgeAnimRef.current) {
      nudgeAnimRef.current.cancel();
      nudgeAnimRef.current = null;
    }
    if (activeSheetAnimRef.current) {
      activeSheetAnimRef.current.cancel();
      activeSheetAnimRef.current = null;
    }
    if (activeBackdropAnimRef.current) {
      activeBackdropAnimRef.current.cancel();
      activeBackdropAnimRef.current = null;
    }
  }, []);

  const triggerDirtyNudge = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet || closingRef.current) return;
    cancelEntranceAnimations();
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = null;
    }
    if (nudgeAnimRef.current) {
      nudgeAnimRef.current.cancel();
      nudgeAnimRef.current = null;
    }
    sheet.classList.remove('vl-sheet-nudge');
    if (typeof sheet.animate === 'function') {
      try {
        const anim = sheet.animate(
          [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            { transform: 'translate3d(0, 9px, 0) scale(0.992)', offset: 0.32 },
            { transform: 'translate3d(0, -2.5px, 0) scale(1.002)', offset: 0.68 },
            { transform: 'translate3d(0, 0, 0) scale(1)' },
          ],
          { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        nudgeAnimRef.current = anim;
        anim.onfinish = () => {
          if (nudgeAnimRef.current === anim) {
            nudgeAnimRef.current = null;
          }
        };
        return;
      } catch {
        // 回退 CSS 关键帧微弹
      }
    }
    requestAnimationFrame(() => {
      if (!closingRef.current) {
        sheet.classList.add('vl-sheet-nudge');
      }
    });
    nudgeTimerRef.current = window.setTimeout(() => {
      nudgeTimerRef.current = null;
      sheet.classList.remove('vl-sheet-nudge');
    }, 300);
  }, [cancelEntranceAnimations]);

  const commitAnimatedClose = useCallback(
    (direction: 'down' | 'fade', releaseVelocity = 0, fromOffset = 0) => {
      if (closingRef.current) return;
      closingRef.current = true;

      const sheet = sheetRef.current;
      const backdrop = backdropRef.current;
      if (!sheet) {
        clearExitTimers();
        cancelEntranceAnimations();
        closingRef.current = false;
        onCloseRef.current();
        return;
      }

      // 先在当前帧采集进场/拖拽过程中的实时 computed 样式，再取消进场动画，避免退场首帧跳变闪烁
      const computedSheet = window.getComputedStyle(sheet);
      const startSheetOpacity = Number.parseFloat(computedSheet.opacity);
      const fromSheetOpacity = Number.isFinite(startSheetOpacity) ? startSheetOpacity : 1;
      const computedBackdropOpacity = backdrop
        ? Number.parseFloat(window.getComputedStyle(backdrop).opacity)
        : 1;
      const fromBackdropOpacity = Number.isFinite(computedBackdropOpacity)
        ? computedBackdropOpacity
        : 1;
      const startTransform =
        fromOffset > 0
          ? `translate3d(0, ${fromOffset.toFixed(1)}px, 0)`
          : computedSheet.transform && computedSheet.transform !== 'none'
            ? computedSheet.transform
            : 'translate3d(0, 0, 0)';

      clearExitTimers();
      cancelEntranceAnimations();
      delete sheet.dataset.sheetDragging;
      // 退场期间保持蒙层继续接管指针事件直至卸载，避免延迟合成点击穿透到底层入口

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

      sheet.classList.remove('vl-sheet-nudge');
      sheet.style.animation = 'none';
      sheet.style.transition = 'none';
      sheet.style.transform = startTransform;
      sheet.style.opacity = String(fromSheetOpacity);
      sheet.style.willChange = 'transform, opacity';
      if (backdrop) {
        backdrop.style.animation = 'none';
        backdrop.style.transition = 'none';
        backdrop.style.opacity = String(fromBackdropOpacity);
      }

      let finalized = false;
      const finishClose = () => {
        if (finalized) return;
        finalized = true;
        if (exitTimerRef.current !== null) {
          window.clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
        closingRef.current = false;
        onCloseRef.current();
      };

      const durMs =
        effectiveDir === 'fade'
          ? 165
          : computeSheetExitDurationMs(
              Math.max(120, Math.max((rect.height || 420) + 48, fromOffset + 220) - Math.max(0, fromOffset)),
              releaseVelocity
            );
      const endTransform =
        effectiveDir === 'fade'
          ? 'scale(0.95)'
          : `translate3d(0, ${Math.max((rect.height || 420) + 48, fromOffset + 220).toFixed(0)}px, 0)`;

      if (typeof sheet.animate === 'function') {
        try {
          const sAnim = sheet.animate(
            [
              { transform: startTransform, opacity: fromSheetOpacity },
              { transform: endTransform, opacity: 0 },
            ],
            { duration: durMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
          );
          activeSheetAnimRef.current = sAnim;
          if (backdrop && typeof backdrop.animate === 'function') {
            activeBackdropAnimRef.current = backdrop.animate(
              [{ opacity: fromBackdropOpacity }, { opacity: 0 }],
              { duration: durMs, easing: 'ease-out', fill: 'forwards' }
            );
          }
          sAnim.finished.then(finishClose, () => {});
          exitTimerRef.current = window.setTimeout(finishClose, durMs + 60);
          return;
        } catch {
          // 回退 CSS transition 退场
        }
      }

      sheet.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durMs}ms ease-out`;
      sheet.style.transform = endTransform;
      sheet.style.opacity = '0';
      if (backdrop) {
        backdrop.style.transition = `opacity ${durMs}ms ease-out`;
        backdrop.style.opacity = '0';
      }
      exitTimerRef.current = window.setTimeout(finishClose, durMs + 40);
    },
    [cancelEntranceAnimations, clearExitTimers]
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

  useLayoutEffect(() => {
    if (!isOpen) return;
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (!sheet) return;

    // 统一在绘制前锚定稳态 GPU 合成层，配合 WAAPI 单次进场，杜绝双重动画闪烁与重渲染重播
    sheet.style.transform = 'translate3d(0, 0, 0)';
    sheet.style.opacity = '1';
    sheet.style.willChange = 'transform, opacity';
    if (backdrop) {
      backdrop.style.opacity = '1';
      backdrop.style.pointerEvents = '';
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced) {
      if (backdrop && typeof backdrop.animate === 'function') {
        try {
          const ba = backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 170,
            easing: 'ease-out',
          });
          enterBackdropAnimRef.current = ba;
          ba.onfinish = () => {
            if (enterBackdropAnimRef.current === ba) {
              enterBackdropAnimRef.current = null;
            }
          };
        } catch {
          // 忽略不支持 WAAPI 的环境
        }
      }
      if (typeof sheet.animate === 'function') {
        try {
          const isDesktop = isDesktopCenteredViewport();
          const sa = sheet.animate(
            isDesktop
              ? [
                  { opacity: 0, transform: 'translate3d(0, 14px, 0) scale(0.97)' },
                  { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
                ]
              : [
                  { opacity: 0.78, transform: 'translate3d(0, 56px, 0)' },
                  { opacity: 1, transform: 'translate3d(0, 0, 0)' },
                ],
            {
              duration: isDesktop ? 200 : 230,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          );
          enterSheetAnimRef.current = sa;
          sa.onfinish = () => {
            if (enterSheetAnimRef.current === sa) {
              enterSheetAnimRef.current = null;
            }
          };
        } catch {
          // 忽略不支持 WAAPI 的环境
        }
      }
    }

    return () => {
      cancelEntranceAnimations();
    };
  }, [isOpen, cancelEntranceAnimations]);

  useEffect(() => {
    if (!isOpen) {
      closingRef.current = false;
      backdropTouchRef.current.active = false;
      backdropTouchRef.current.touchId = null;
      backdropPointerDownRef.current.active = false;
      cancelEntranceAnimations();
      clearExitTimers();
    }
    return () => {
      cancelEntranceAnimations();
      clearExitTimers();
      closingRef.current = false;
    };
  }, [isOpen, cancelEntranceAnimations, clearExitTimers]);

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
      sheet.style.transform = 'translate3d(0, 0, 0)';
      sheet.style.opacity = '1';
      sheet.style.willChange = 'transform, opacity';
      if (backdrop) {
        backdrop.style.transition = '';
        backdrop.style.opacity = '1';
      }
    };

    const stopEntranceAnimation = () => {
      cancelEntranceAnimations();
      if (nudgeAnimRef.current) {
        nudgeAnimRef.current.cancel();
        nudgeAnimRef.current = null;
      }
      sheet.classList.remove('vl-sheet-nudge');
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

      if (settleTimer !== null || rafId !== null) {
        cancelPending();
        clearStyles();
      }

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
    window.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true, capture: true });

    return () => {
      detachInterrupt();
      if (settleTimer !== null || rafId !== null) {
        cancelPending();
        clearStyles();
      }
      sheet.removeEventListener('click', onClickCapture, true);
      sheet.removeEventListener('touchstart', onTouchStart, true);
      sheet.removeEventListener('touchmove', onTouchMove, true);
      window.removeEventListener('touchend', onTouchEnd, true);
      window.removeEventListener('touchcancel', onTouchCancel, true);
    };
  }, [isOpen, resolvedPullMode, cancelEntranceAnimations, commitAnimatedClose]);

  if (!isOpen) return null;

  const dismissFromBackdrop = () => {
    if (closingRef.current) return;
    if (performance.now() < suppressBackdropClickUntilRef.current) return;
    if (!closeOnBackdropRef.current) return;

    if (hasUnsavedRef.current) {
      triggerDirtyNudge();
      return;
    }

    commitAnimatedClose(isDesktopCenteredViewport() ? 'fade' : 'down', 0.35, 0);
  };

  const handleBackdropTouchStart: React.TouchEventHandler<HTMLDivElement> = (e) => {
    if (e.target !== backdropRef.current || e.touches.length !== 1) {
      backdropTouchRef.current.active = false;
      backdropTouchRef.current.touchId = null;
      return;
    }
    const touch = e.touches[0];
    backdropTouchRef.current = {
      active: true,
      x: touch.clientX,
      y: touch.clientY,
      touchId: touch.identifier,
    };
  };

  const handleBackdropTouchCancel: React.TouchEventHandler<HTMLDivElement> = () => {
    backdropTouchRef.current.active = false;
    backdropTouchRef.current.touchId = null;
  };

  const handleBackdropTouchEnd: React.TouchEventHandler<HTMLDivElement> = (e) => {
    const start = backdropTouchRef.current;
    if (!start.active || e.target !== backdropRef.current) {
      backdropTouchRef.current.active = false;
      backdropTouchRef.current.touchId = null;
      return;
    }
    const touch = findTouchById(e.changedTouches, start.touchId) ?? e.changedTouches[0];
    backdropTouchRef.current = { active: false, x: 0, y: 0, touchId: null };
    if (!touch) return;
    if (!isValidBackdropTap(start.x, start.y, touch.clientX, touch.clientY)) return;

    if (performance.now() < suppressBackdropClickUntilRef.current) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    // 立即安装窗口级捕获护盾并延长抑制窗口，拦截紧随 touchend 的延迟合成 mousedown/mouseup/click
    installBackdropGhostClickShield(touch.clientX, touch.clientY, 480);
    dismissFromBackdrop();
    suppressBackdropClickUntilRef.current = performance.now() + 480;
  };

  const handleBackdropPointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (e.pointerType === 'touch') return;
    backdropPointerDownRef.current = {
      active: e.target === backdropRef.current,
      x: e.clientX,
      y: e.clientY,
    };
  };

  const handleBackdropClick: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (e.target !== backdropRef.current) return;
    const down = backdropPointerDownRef.current;
    backdropPointerDownRef.current = { active: false, x: 0, y: 0 };
    if (performance.now() < suppressBackdropClickUntilRef.current) return;

    const isProgrammaticClick = e.detail === 0;
    const isValidMouseClick = down.active && isValidBackdropTap(down.x, down.y, e.clientX, e.clientY);
    if (!isValidMouseClick && !isProgrammaticClick) return;

    e.preventDefault();
    e.stopPropagation();
    dismissFromBackdrop();
  };

  const node = (
    <div
      ref={backdropRef}
      onTouchStart={handleBackdropTouchStart}
      onTouchEnd={handleBackdropTouchEnd}
      onTouchCancel={handleBackdropTouchCancel}
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
      className={`fixed inset-0 ${zIndexClass} overflow-hidden t-modal-backdrop cursor-pointer touch-manipulation flex items-end sm:items-center justify-center`}
    >
      <div
        ref={sheetRef}
        data-gesture-sheet-root="true"
        className={`${sheetClassName} cursor-default`}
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
  const enterDialogAnimRef = useRef<Animation | null>(null);
  const enterBackdropAnimRef = useRef<Animation | null>(null);
  const dialogAnimRef = useRef<Animation | null>(null);
  const backdropAnimRef = useRef<Animation | null>(null);

  const cancelEntranceAnims = useCallback(() => {
    enterDialogAnimRef.current?.cancel();
    enterBackdropAnimRef.current?.cancel();
    enterDialogAnimRef.current = null;
    enterBackdropAnimRef.current = null;
  }, []);

  const animatedCancel = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const dialog = dialogRef.current;
    const backdrop = backdropRef.current;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!dialog || prefersReduced) {
      cancelEntranceAnims();
      closingRef.current = false;
      onCancelRef.current();
      return;
    }
    const durMs = 150;
    const computedDialog = window.getComputedStyle(dialog);
    const startTransform =
      computedDialog.transform && computedDialog.transform !== 'none'
        ? computedDialog.transform
        : 'scale(1)';
    const parsedOp = Number.parseFloat(computedDialog.opacity);
    const fromOp = Number.isFinite(parsedOp) ? parsedOp : 1;
    const parsedBdOp = backdrop
      ? Number.parseFloat(window.getComputedStyle(backdrop).opacity)
      : 1;
    const fromBdOp = Number.isFinite(parsedBdOp) ? parsedBdOp : 1;

    cancelEntranceAnims();
    if (backdrop) {
      backdrop.style.animation = 'none';
      backdrop.style.transition = 'none';
      backdrop.style.opacity = String(fromBdOp);
    }

    dialog.style.animation = 'none';
    dialog.style.transition = 'none';
    dialog.style.transform = startTransform;
    dialog.style.opacity = String(fromOp);
    dialog.style.willChange = 'transform, opacity';

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      closingRef.current = false;
      onCancelRef.current();
    };

    if (typeof dialog.animate === 'function') {
      try {
        const da = dialog.animate(
          [
            { transform: startTransform, opacity: fromOp },
            { transform: 'scale(0.94)', opacity: 0 },
          ],
          { duration: durMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
        );
        dialogAnimRef.current = da;
        if (backdrop && typeof backdrop.animate === 'function') {
          backdropAnimRef.current = backdrop.animate(
            [{ opacity: fromBdOp }, { opacity: 0 }],
            { duration: durMs, easing: 'ease-out', fill: 'forwards' }
          );
        }
        da.finished.then(finish, () => {});
        timerRef.current = window.setTimeout(finish, durMs + 50);
        return;
      } catch {
        // 回退 CSS transition 退场
      }
    }

    dialog.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durMs}ms ease-out`;
    dialog.style.transform = 'scale(0.94)';
    dialog.style.opacity = '0';
    if (backdrop) {
      backdrop.style.transition = `opacity ${durMs}ms ease-out`;
      backdrop.style.opacity = '0';
    }
    timerRef.current = window.setTimeout(finish, durMs + 20);
  }, [cancelEntranceAnims]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    const backdrop = backdropRef.current;
    if (!dialog) return;

    dialog.style.transform = 'scale(1)';
    dialog.style.opacity = '1';
    dialog.style.willChange = 'transform, opacity';
    if (backdrop) {
      backdrop.style.opacity = '1';
      backdrop.style.pointerEvents = '';
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced) {
      if (backdrop && typeof backdrop.animate === 'function') {
        try {
          const ba = backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 160,
            easing: 'ease-out',
          });
          enterBackdropAnimRef.current = ba;
          ba.onfinish = () => {
            if (enterBackdropAnimRef.current === ba) {
              enterBackdropAnimRef.current = null;
            }
          };
        } catch {
          // 忽略不支持 WAAPI 的环境
        }
      }
      if (typeof dialog.animate === 'function') {
        try {
          const da = dialog.animate(
            [
              { opacity: 0, transform: 'scale(0.94)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
          enterDialogAnimRef.current = da;
          da.onfinish = () => {
            if (enterDialogAnimRef.current === da) {
              enterDialogAnimRef.current = null;
            }
          };
        } catch {
          // 忽略不支持 WAAPI 的环境
        }
      }
    }

    return () => {
      cancelEntranceAnims();
    };
  }, [isOpen, cancelEntranceAnims]);

  useEffect(() => {
    if (!isOpen) {
      closingRef.current = false;
      cancelEntranceAnims();
      dialogAnimRef.current?.cancel();
      backdropAnimRef.current?.cancel();
      dialogAnimRef.current = null;
      backdropAnimRef.current = null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      cancelEntranceAnims();
      dialogAnimRef.current?.cancel();
      backdropAnimRef.current?.cancel();
      dialogAnimRef.current = null;
      backdropAnimRef.current = null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      closingRef.current = false;
    };
  }, [isOpen, cancelEntranceAnims]);

  useModalBackLayer(isOpen, animatedCancel, backLayerKey);

  if (!isOpen) return null;

  const portalRoot = document.getElementById('app-modal-root') ?? document.body;
  return createPortal(
    <div
      ref={backdropRef}
      className={`fixed inset-0 ${zIndexClass} t-modal-backdrop flex items-center justify-center p-5`}
    >
      <div ref={dialogRef} data-gesture-dialog-root="true" className={dialogClassName}>
        {children}
      </div>
    </div>,
    portalRoot
  );
};
