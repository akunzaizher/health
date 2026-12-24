import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { afterNextVsync } from '../services/vsyncScheduler';
import { useSwipeRightBack } from '../utils/useSwipeRightBack';

interface SwipeBackStackProps {
  isSubpageOpen: boolean;
  subpageKey: string;
  onCloseSubpage: () => void;
  base: React.ReactNode;
  subpage: React.ReactNode;
  className?: string;
  swipeDisabled?: boolean;
}

const ENTER_MS = 220;
const EXIT_MS = 210;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * Shared iOS-style GPU stack layer driven purely by inline `transform` transitions
 * synced to native VSync. Keeping exit content mounted until `transitionend` ensures
 * both gesture right-swipe and button/system Back glide smoothly with zero snap-back.
 */
export const SwipeBackStack: React.FC<SwipeBackStackProps> = ({
  isSubpageOpen,
  subpageKey,
  onCloseSubpage,
  base,
  subpage,
  className = '',
  swipeDisabled = false,
}) => {
  const underlayRef = useRef<HTMLDivElement | null>(null);
  const subpageRef = useRef<HTMLDivElement | null>(null);
  const committedBySwipeRef = useRef(false);
  const prevOpenRef = useRef(false);
  const prevKeyRef = useRef<string | null>(null);
  const animCleanupRef = useRef<(() => void) | null>(null);
  const animTimerRef = useRef<number | null>(null);

  const [cachedSubpage, setCachedSubpage] = useState<{
    key: string;
    node: React.ReactNode;
  } | null>(() => (isSubpageOpen ? { key: subpageKey, node: subpage } : null));

  const lastLiveSubpageRef = useRef<{ key: string; node: React.ReactNode } | null>(
    isSubpageOpen ? { key: subpageKey, node: subpage } : null
  );
  if (isSubpageOpen) {
    lastLiveSubpageRef.current = { key: subpageKey, node: subpage };
  }

  const isClosing = !isSubpageOpen && cachedSubpage !== null;
  const activeLayerKey = isSubpageOpen ? subpageKey : cachedSubpage?.key ?? '';
  const activeLayerNode = isSubpageOpen ? subpage : cachedSubpage?.node ?? null;
  const shouldRenderSubpage = isSubpageOpen || cachedSubpage !== null;

  const clearAnim = () => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    if (animCleanupRef.current) {
      const fn = animCleanupRef.current;
      animCleanupRef.current = null;
      fn();
    }
  };

  useSwipeRightBack(subpageRef, isSubpageOpen && !swipeDisabled, onCloseSubpage, {
    underlayRef,
    onWillCommit: () => {
      committedBySwipeRef.current = true;
    },
  });

  useLayoutEffect(() => {
    const underlay = underlayRef.current;
    const el = subpageRef.current;
    const wasOpen = prevOpenRef.current;
    const prevKey = prevKeyRef.current;
    prevOpenRef.current = isSubpageOpen;
    prevKeyRef.current = isSubpageOpen ? subpageKey : null;

    if (isSubpageOpen) {
      committedBySwipeRef.current = false;
      setCachedSubpage({ key: subpageKey, node: subpage });

      const keyChanged = prevKey !== subpageKey;
      if (!wasOpen || keyChanged) {
        clearAnim();
        if (!el || !underlay) return;

        if (prefersReducedMotion()) {
          el.style.transition = '';
          el.style.willChange = 'auto';
          el.style.transform = 'translate3d(0, 0, 0)';
          underlay.style.transition = '';
          underlay.style.willChange = 'auto';
          underlay.style.transform = 'translate3d(-24%, 0, 0)';
          underlay.style.visibility = 'hidden';
          return;
        }

        el.style.transition = 'none';
        el.style.willChange = 'transform';
        el.style.transform = 'translate3d(100%, 0, 0)';

        underlay.style.visibility = '';
        underlay.style.transition = 'none';
        underlay.style.willChange = 'transform';
        underlay.style.transform = 'translate3d(0, 0, 0)';

        let done = false;
        const onEnd = (ev: TransitionEvent) => {
          if (ev.target === el && ev.propertyName === 'transform') finalizeOpen();
        };
        const finalizeOpen = () => {
          if (done) return;
          done = true;
          cancelVsync();
          el.removeEventListener('transitionend', onEnd);
          if (animTimerRef.current !== null) {
            window.clearTimeout(animTimerRef.current);
            animTimerRef.current = null;
          }
          if (animCleanupRef.current === cleanupOpen) {
            animCleanupRef.current = null;
          }
          if (!el.dataset.swipeBackDragging) {
            el.style.transition = '';
            el.style.willChange = 'auto';
            el.style.transform = 'translate3d(0, 0, 0)';
            underlay.style.transition = '';
            underlay.style.willChange = 'auto';
            underlay.style.transform = 'translate3d(-24%, 0, 0)';
            underlay.style.visibility = 'hidden';
          }
        };
        const cleanupOpen = () => {
          done = true;
          cancelVsync();
          el.removeEventListener('transitionend', onEnd);
        };
        const cancelVsync = afterNextVsync(() => {
          if (done || el.dataset.swipeBackDragging) return;
          el.style.transition = `transform ${ENTER_MS}ms ${SLIDE_EASING}`;
          el.style.transform = 'translate3d(0, 0, 0)';
          underlay.style.transition = `transform ${ENTER_MS}ms ${SLIDE_EASING}`;
          underlay.style.transform = 'translate3d(-24%, 0, 0)';
        });

        el.addEventListener('transitionend', onEnd);
        animCleanupRef.current = cleanupOpen;
        animTimerRef.current = window.setTimeout(finalizeOpen, ENTER_MS + 35);
      }
      return;
    }

    // Subpage closed
    if (!wasOpen) {
      if (underlay) {
        underlay.style.visibility = '';
        underlay.style.transition = '';
        underlay.style.willChange = 'auto';
        underlay.style.transform = 'translate3d(0, 0, 0)';
      }
      return;
    }

    clearAnim();

    if (committedBySwipeRef.current || prefersReducedMotion() || !el || !underlay) {
      committedBySwipeRef.current = false;
      if (underlay) {
        underlay.style.visibility = '';
        underlay.style.transition = '';
        underlay.style.willChange = 'auto';
        underlay.style.transform = 'translate3d(0, 0, 0)';
      }
      setCachedSubpage(null);
      return;
    }

    // Programmatic Back / hardware Back: glide out smoothly keeping cached subpage mounted.
    if (lastLiveSubpageRef.current) {
      setCachedSubpage(lastLiveSubpageRef.current);
    }

    el.style.transition = 'none';
    el.style.willChange = 'transform';
    el.style.transform = 'translate3d(0, 0, 0)';

    underlay.style.visibility = '';
    underlay.style.transition = 'none';
    underlay.style.willChange = 'transform';
    underlay.style.transform = 'translate3d(-24%, 0, 0)';

    let done = false;
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target === el && ev.propertyName === 'transform') finalizeClose();
    };
    const finalizeClose = () => {
      if (done) return;
      done = true;
      cancelVsync();
      el.removeEventListener('transitionend', onEnd);
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
        animTimerRef.current = null;
      }
      if (animCleanupRef.current === cleanupClose) {
        animCleanupRef.current = null;
      }
      underlay.style.visibility = '';
      underlay.style.transition = '';
      underlay.style.willChange = 'auto';
      underlay.style.transform = 'translate3d(0, 0, 0)';
      setCachedSubpage(null);
    };
    const cleanupClose = () => {
      done = true;
      cancelVsync();
      el.removeEventListener('transitionend', onEnd);
    };
    const cancelVsync = afterNextVsync(() => {
      if (done) return;
      el.style.transition = `transform ${EXIT_MS}ms ${SLIDE_EASING}`;
      el.style.transform = 'translate3d(100%, 0, 0)';
      underlay.style.transition = `transform ${EXIT_MS}ms ${SLIDE_EASING}`;
      underlay.style.transform = 'translate3d(0, 0, 0)';
    });

    el.addEventListener('transitionend', onEnd);
    animCleanupRef.current = cleanupClose;
    animTimerRef.current = window.setTimeout(finalizeClose, EXIT_MS + 35);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSubpageOpen, subpageKey]);

  useEffect(() => {
    return () => {
      clearAnim();
    };
  }, []);

  return (
    <div className={`relative flex-1 min-h-0 overflow-hidden flex flex-col ${className}`}>
      <div
        ref={underlayRef}
        aria-hidden={isSubpageOpen}
        className={`flex-1 min-h-0 flex flex-col ${
          isSubpageOpen || isClosing ? 'pointer-events-none select-none' : ''
        }`}
      >
        {base}
      </div>

      {shouldRenderSubpage && (
        <div
          key={activeLayerKey}
          ref={subpageRef}
          className={`vl-subpage-surface absolute inset-0 z-30 flex flex-col overflow-hidden ${
            isClosing ? 'pointer-events-none select-none' : ''
          }`}
          style={{
            transform: isSubpageOpen ? undefined : 'translate3d(0, 0, 0)',
          }}
        >
          {activeLayerNode}
        </div>
      )}
    </div>
  );
};
