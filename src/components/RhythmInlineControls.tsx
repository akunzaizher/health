import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sun, Undo2 } from 'lucide-react';
import type { BristolType, UrineColorLevel } from '../types/health';
import { BRISTOL_SCALE_META, URINE_COLOR_META } from '../utils/toiletHealth';
import {
  clampSleepArcEndpoint,
  describeSleepArcPath,
  dialAngleDegToMinutes,
  formatMinutesToTimeStr,
  isAngleWithinClockwiseArc,
  minutesToDialAngleDeg,
  mlToWaterRulerSlot,
  parseTimeStrSafe,
  pointerRatioToDiscreteLevel,
  pointerToDialAngleDeg,
  polarToCartesian,
  resolveWaterRulerMagneticSlot,
  shiftSleepInterval,
  snapWaterMl,
  WATER_RULER_MIN_OFFSET_SLOTS,
  WATER_RULER_SUBDIVISIONS,
  waterRulerSlotToMl,
} from '../utils/rhythmControlsMath';
import { triggerKeyHaptic } from '../services/hapticFeedback';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';

export interface RhythmUndoItem {
  key: string;
  message: string;
  onUndo: () => void;
}

interface RhythmUndoBarProps {
  item: RhythmUndoItem | null;
  accentColor?: string;
}

export const RhythmUndoBar: React.FC<RhythmUndoBarProps> = ({ item, accentColor }) => {
  if (!item) return null;
  return (
    <div className="px-4 pb-2 shrink-0">
      <div
        key={item.key}
        className="vl-undo-in t-pill-soft rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold tabular-nums"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: accentColor ?? 'var(--t-accent)' }}
          />
          <span className="truncate">{item.message}</span>
        </span>
        <button
          type="button"
          onClick={item.onUndo}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full t-card text-[11px] font-extrabold shrink-0 active:scale-95 transition"
          style={{ color: accentColor ?? 'var(--t-accent)' }}
        >
          <Undo2 className="w-3 h-3" />
          <span>撤销</span>
        </button>
      </div>
    </div>
  );
};

interface RhythmSwipeTabsProps {
  activeIndex: number;
  count: 2;
  onChangeIndex: (idx: number) => void;
  className?: string;
  children: [React.ReactNode, React.ReactNode];
}

function hasBlockedSwipeTarget(target: HTMLElement | null, boundary: HTMLElement): boolean {
  let node: HTMLElement | null = target;
  while (node && node !== boundary) {
    if (
      node.dataset?.noPageSwipe === 'true' ||
      node.dataset?.noSheetDrag === 'true' ||
      node.getAttribute('role') === 'slider'
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function findHorizontalScrollableAncestor(
  target: HTMLElement | null,
  boundary: HTMLElement
): HTMLElement | null {
  let node: HTMLElement | null = target;
  while (node && node !== boundary) {
    if (node.scrollWidth > node.clientWidth + 4) {
      const ox = window.getComputedStyle(node).overflowX;
      if (ox === 'auto' || ox === 'scroll') {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * 2-pane horizontal swipe container isolated from vertical ElasticScrollView,
 * GestureSheet pull-down, and inline sliders. Capture-phase listeners ensure
 * smooth left/right page transitions across nested cards and scroll strips.
 */
export const RhythmSwipeTabs: React.FC<RhythmSwipeTabsProps> = ({
  activeIndex,
  count,
  onChangeIndex,
  className = '',
  children,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activeIdxRef = useRef(activeIndex);
  activeIdxRef.current = activeIndex;
  const onChangeRef = useRef(onChangeIndex);
  onChangeRef.current = onChangeIndex;

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let offsetPx = 0;
    let innerHScroller: HTMLElement | null = null;
    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let rafId: number | null = null;
    let suppressClickUntil = 0;

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const setTrackPercent = (idx: number, animate: boolean) => {
      track.style.transition = animate ? 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      track.style.transform = `translate3d(-${(idx * 100) / count}%, 0, 0)`;
    };

    const isOuterDragging = () =>
      Boolean(
        viewport.closest('[data-sheet-dragging="true"]') ||
          viewport.querySelector('[data-elastic-dragging="true"]')
      );

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (
        !target ||
        target.closest('input, textarea, select, [role="slider"], [data-no-page-swipe="true"], [data-no-sheet-drag="true"]') ||
        hasBlockedSwipeTarget(target, viewport)
      ) {
        return;
      }
      innerHScroller = findHorizontalScrollableAncestor(target, viewport);
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      lastTs = performance.now();
      velocityX = 0;
      offsetPx = 0;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      if (isOuterDragging()) {
        finish(true);
        return;
      }
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        finish(true);
        return;
      }
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (mode === 'pending') {
        if (!e.cancelable || (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 1.15)) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) >= 7 && Math.abs(dx) > Math.abs(dy) * 1.05) {
          if (innerHScroller) {
            const maxLeft = Math.max(0, innerHScroller.scrollWidth - innerHScroller.clientWidth);
            if (
              (dx < 0 && innerHScroller.scrollLeft < maxLeft - 2) ||
              (dx > 0 && innerHScroller.scrollLeft > 2)
            ) {
              mode = 'vertical';
              return;
            }
          }
          mode = 'horizontal';
        } else {
          return;
        }
      }

      if (e.cancelable) {
        e.preventDefault();
        e.stopPropagation();
      }
      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      velocityX = velocityX * 0.4 + ((t.clientX - lastX) / dt) * 0.6;
      lastX = t.clientX;
      lastTs = now;

      const curIdx = activeIdxRef.current;
      const atLeftEdge = curIdx === 0 && dx > 0;
      const atRightEdge = curIdx === count - 1 && dx < 0;
      offsetPx = atLeftEdge || atRightEdge ? dx * 0.24 : dx;

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode !== 'horizontal') return;
          const w = Math.max(1, viewport.clientWidth);
          const basePx = -curIdx * w;
          track.style.transition = 'none';
          track.style.transform = `translate3d(${(basePx + offsetPx).toFixed(1)}px, 0, 0)`;
        });
      }
    };

    const finish = (cancelled: boolean) => {
      activeTouchId = null;
      innerHScroller = null;
      const finishedMode = mode;
      mode = 'idle';
      cancelRaf();
      if (finishedMode !== 'horizontal') return;

      const now = performance.now();
      suppressClickUntil = now + 240;
      const curIdx = activeIdxRef.current;
      const w = Math.max(1, viewport.clientWidth);
      const distThreshold = Math.min(44, w * 0.16);
      const recentVx = now - lastTs < 120 ? velocityX : 0;
      const committed =
        !cancelled &&
        (Math.abs(offsetPx) >= distThreshold ||
          (Math.abs(offsetPx) >= 18 && Math.abs(recentVx) >= 0.28 && offsetPx * recentVx > 0));

      let nextIdx = curIdx;
      if (committed) {
        if (offsetPx < 0 && curIdx < count - 1) nextIdx = curIdx + 1;
        else if (offsetPx > 0 && curIdx > 0) nextIdx = curIdx - 1;
      }
      setTrackPercent(nextIdx, true);
      if (nextIdx !== curIdx) {
        triggerKeyHaptic('key');
        onChangeRef.current(nextIdx);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finish(false);
    };
    const onTouchCancel = () => finish(true);
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') finish(true);
    });

    viewport.addEventListener('click', onClickCapture, true);
    viewport.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelRaf();
      viewport.removeEventListener('click', onClickCapture, true);
      viewport.removeEventListener('touchstart', onTouchStart, true);
      viewport.removeEventListener('touchmove', onTouchMove, true);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [count]);

  return (
    <div ref={viewportRef} className={`flex-1 min-h-0 overflow-hidden relative ${className}`}>
      <div
        ref={trackRef}
        className="w-[200%] h-full flex"
        style={{
          transform: `translate3d(-${(activeIndex * 100) / count}%, 0, 0)`,
          transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
      >
        <div className="w-1/2 h-full min-h-0 flex flex-col">{children[0]}</div>
        <div className="w-1/2 h-full min-h-0 flex flex-col">{children[1]}</div>
      </div>
    </div>
  );
};

export interface WaterRulerVesselMark {
  id: string;
  name: string;
  capacityMl: number;
}

interface WaterRulerScrubberProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  vessels?: ReadonlyArray<WaterRulerVesselMark>;
  onLiveChange?: (ml: number, matchedVessel: WaterRulerVesselMark | null) => void;
  onChange: (ml: number) => void;
}

const VESSEL_SLOT_PX = 76;
const RULER_OVERSCROLL_FACTOR = 0.22;
const RULER_COAST_DECAY_60 = 0.945;
const RULER_HAPTIC_MIN_MS = 28;
const RULER_GLIDE_MS = 230;
const RULER_SETTLE_MS = 135;
const RULER_VESSEL_SNAP_SLOTS = 0.18;

interface RulerTrackProps {
  vessels: ReadonlyArray<WaterRulerVesselMark>;
  trackRef: React.RefObject<HTMLDivElement | null>;
  initialOffsetPx: number;
  onVesselButtonClick: (index: number) => void;
  registerVesselNode: (index: number, el: HTMLButtonElement | null) => void;
}

const RulerTrack = React.memo<RulerTrackProps>(
  ({ vessels, trackRef, initialOffsetPx, onVesselButtonClick, registerVesselNode }) => {
    const lastIdx = Math.max(0, vessels.length - 1);

    const minorSlots = useMemo(() => {
      const out: number[] = [];
      for (let k = 1; k < WATER_RULER_SUBDIVISIONS; k++) {
        out.push(-WATER_RULER_MIN_OFFSET_SLOTS * (k / WATER_RULER_SUBDIVISIONS));
      }
      for (let i = 0; i < lastIdx; i++) {
        for (let k = 1; k < WATER_RULER_SUBDIVISIONS; k++) {
          out.push(i + k / WATER_RULER_SUBDIVISIONS);
        }
      }
      return out;
    }, [lastIdx]);

    const totalWidthPx = (lastIdx + WATER_RULER_MIN_OFFSET_SLOTS) * VESSEL_SLOT_PX;
    const minEdgePx = -WATER_RULER_MIN_OFFSET_SLOTS * VESSEL_SLOT_PX;

    return (
      <div
        ref={trackRef}
        className="absolute top-0 bottom-0 left-1/2 will-change-transform"
        style={{
          width: `${totalWidthPx}px`,
          transform: `translate3d(${initialOffsetPx.toFixed(2)}px, 0, 0)`,
        }}
      >
        {/* Leading min boundary subtle tick */}
        <span
          aria-hidden="true"
          className="absolute top-[5px] -translate-x-1/2 w-[1.5px] h-2 rounded-full pointer-events-none"
          style={{
            left: `${minEdgePx}px`,
            backgroundColor: 'var(--t-text-muted)',
            opacity: 0.25,
          }}
        />

        {/* Minor interval fine ticks */}
        {minorSlots.map((slotPos) => (
          <span
            key={slotPos.toFixed(3)}
            aria-hidden="true"
            className="absolute top-[5px] -translate-x-1/2 w-[1.5px] h-2 rounded-full pointer-events-none"
            style={{
              left: `${(slotPos * VESSEL_SLOT_PX).toFixed(2)}px`,
              backgroundColor: 'var(--t-text-muted)',
              opacity: 0.28,
            }}
          />
        ))}

        {/* Major vessel ticks & frameless clickable labels */}
        {vessels.map((vessel, idx) => {
          const x = idx * VESSEL_SLOT_PX;
          return (
            <React.Fragment key={vessel.id}>
              <span
                aria-hidden="true"
                className="absolute top-0 -translate-x-1/2 w-[2px] h-[18px] rounded-full pointer-events-none"
                style={{
                  left: `${x}px`,
                  backgroundColor: 'var(--t-water)',
                  opacity: 0.8,
                }}
              />
              <button
                ref={(el) => registerVesselNode(idx, el)}
                type="button"
                data-vessel-slot={idx}
                data-vessel-ml={vessel.capacityMl}
                onClick={() => onVesselButtonClick(idx)}
                className="absolute top-[20px] px-1.5 py-0.5 flex flex-col items-center leading-none whitespace-nowrap transition-[opacity,transform,color] duration-100"
                style={{
                  left: `${x}px`,
                  transform: 'translateX(-50%) scale(1)',
                  color: 'var(--t-text-secondary)',
                  opacity: 0.6,
                }}
              >
                <span className="text-[11px] font-bold leading-tight">{vessel.name}</span>
                <span className="text-[9px] font-semibold opacity-75 leading-none mt-0.5 tabular-nums">
                  {vessel.capacityMl}
                </span>
              </button>
            </React.Fragment>
          );
        })}
      </div>
    );
  }
);
RulerTrack.displayName = 'RulerTrack';

export const WaterRulerScrubber: React.FC<WaterRulerScrubberProps> = ({
  value,
  min = 10,
  max = 2000,
  step = 10,
  vessels = [],
  onLiveChange,
  onChange,
}) => {
  const capacitiesKey = vessels.map((v) => v.capacityMl).join(',');
  const vesselCaps = useMemo(
    () => vessels.map((v) => v.capacityMl),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [capacitiesKey]
  );
  const safeMax = vesselCaps.length > 0 ? vesselCaps[vesselCaps.length - 1] : Math.max(min, Math.round(max / step) * step);
  const minSlot = -WATER_RULER_MIN_OFFSET_SLOTS;
  const maxSlot = Math.max(0, vesselCaps.length - 1);
  const clampedValue = snapWaterMl(value, min, safeMax, step);
  const initialSlot = mlToWaterRulerSlot(clampedValue, vesselCaps, min);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const mlTextRef = useRef<HTMLSpanElement | null>(null);
  const vesselBadgeRef = useRef<HTMLSpanElement | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const vesselNodesRef = useRef<Map<number, HTMLButtonElement>>(new Map());

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onLiveChangeRef = useRef(onLiveChange);
  onLiveChangeRef.current = onLiveChange;
  const vesselsRef = useRef(vessels);
  vesselsRef.current = vessels;
  const vesselCapsRef = useRef(vesselCaps);
  vesselCapsRef.current = vesselCaps;

  const posSlotRef = useRef<number>(initialSlot);
  const velSlotPerMsRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const isAnimatingRef = useRef(false);
  const lastCommittedRef = useRef<number>(clampedValue);
  const lastDisplayMlRef = useRef<number>(clampedValue);
  const lastActiveVesselIdxRef = useRef<number | null>(null);
  const lastHapticTsRef = useRef<number>(0);
  const suppressClickUntilRef = useRef<number>(0);

  const dragMetaRef = useRef<{
    pointerId: number;
    captured: boolean;
    moved: boolean;
    startX: number;
    startPosSlot: number;
    downVesselIdx: number | null;
    samples: Array<{ x: number; ts: number }>;
  } | null>(null);

  const findExactVesselIdx = (ml: number): number | null => {
    const idx = vesselCapsRef.current.indexOf(ml);
    return idx >= 0 ? idx : null;
  };

  const updateVesselNodeStyle = (activeIdx: number | null) => {
    const prevIdx = lastActiveVesselIdxRef.current;
    if (prevIdx === activeIdx) return;
    lastActiveVesselIdxRef.current = activeIdx;
    if (prevIdx !== null) {
      const prevEl = vesselNodesRef.current.get(prevIdx);
      if (prevEl) {
        prevEl.style.color = 'var(--t-text-secondary)';
        prevEl.style.opacity = '0.6';
        prevEl.style.transform = 'translateX(-50%) scale(1)';
      }
    }
    if (activeIdx !== null) {
      const nextEl = vesselNodesRef.current.get(activeIdx);
      if (nextEl) {
        nextEl.style.color = 'var(--t-water)';
        nextEl.style.opacity = '1';
        nextEl.style.transform = 'translateX(-50%) scale(1.06)';
      }
    }
  };

  const updateDom = (continuousSlot: number, allowHaptic: boolean) => {
    const offsetPx = -continuousSlot * VESSEL_SLOT_PX;
    if (trackRef.current) {
      trackRef.current.style.transform = `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
    }
    const displayMl = waterRulerSlotToMl(continuousSlot, vesselCapsRef.current, min, step);
    const vesselIdx = findExactVesselIdx(displayMl);
    const vessel = vesselIdx !== null ? vesselsRef.current[vesselIdx] ?? null : null;

    if (displayMl !== lastDisplayMlRef.current) {
      lastDisplayMlRef.current = displayMl;
      if (mlTextRef.current) {
        mlTextRef.current.textContent = String(displayMl);
      }
      if (vesselBadgeRef.current) {
        vesselBadgeRef.current.textContent = vessel ? `· ${vessel.name}` : '\u00A0';
        vesselBadgeRef.current.style.opacity = vessel ? '1' : '0';
      }
      updateVesselNodeStyle(vesselIdx);
      if (sliderRef.current) {
        sliderRef.current.setAttribute('aria-valuenow', String(displayMl));
      }
      onLiveChangeRef.current?.(displayMl, vessel);
      if (allowHaptic) {
        const now = performance.now();
        if (now - lastHapticTsRef.current >= RULER_HAPTIC_MIN_MS) {
          lastHapticTsRef.current = now;
          triggerKeyHaptic('key');
        }
      }
    }
  };

  const stopAnimation = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    isAnimatingRef.current = false;
  };

  const commitSlot = (targetSlot: number, targetMl: number) => {
    const clampedSlot = Math.max(minSlot, Math.min(maxSlot, targetSlot));
    posSlotRef.current = clampedSlot;
    updateDom(clampedSlot, false);
    if (targetMl !== lastCommittedRef.current) {
      lastCommittedRef.current = targetMl;
      onChangeRef.current(targetMl);
    }
  };

  const glideToSlot = (targetSlot: number, targetMl: number, durationMs: number) => {
    stopAnimation();
    const clampedTarget = Math.max(minSlot, Math.min(maxSlot, targetSlot));
    const startSlot = posSlotRef.current;
    if (Math.abs(clampedTarget - startSlot) < 0.004) {
      commitSlot(clampedTarget, targetMl);
      return;
    }
    isAnimatingRef.current = true;
    const startTs = performance.now();

    const stepFrame = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const curSlot = startSlot + (clampedTarget - startSlot) * eased;
      posSlotRef.current = curSlot;
      updateDom(curSlot, false);
      if (t < 1) {
        rafIdRef.current = requestAnimationFrame(stepFrame);
      } else {
        rafIdRef.current = null;
        isAnimatingRef.current = false;
        commitSlot(clampedTarget, targetMl);
      }
    };
    rafIdRef.current = requestAnimationFrame(stepFrame);
  };

  const startCoast = (initialVelSlotPerMs: number) => {
    stopAnimation();
    if (posSlotRef.current < minSlot || posSlotRef.current > maxSlot) {
      const boundSlot = posSlotRef.current < minSlot ? minSlot : maxSlot;
      const boundMl = boundSlot === minSlot ? min : safeMax;
      glideToSlot(boundSlot, boundMl, RULER_GLIDE_MS);
      return;
    }
    if (Math.abs(initialVelSlotPerMs) < 0.001) {
      const snapped = resolveWaterRulerMagneticSlot(
        posSlotRef.current,
        vesselCapsRef.current,
        min,
        step,
        RULER_VESSEL_SNAP_SLOTS
      );
      glideToSlot(snapped.slot, snapped.ml, RULER_SETTLE_MS);
      return;
    }
    isAnimatingRef.current = true;
    velSlotPerMsRef.current = Math.max(-0.06, Math.min(0.06, initialVelSlotPerMs));
    let prevTs = performance.now();

    const coastFrame = (now: number) => {
      const dt = Math.min(48, Math.max(1, now - prevTs));
      prevTs = now;
      let nextPos = posSlotRef.current + velSlotPerMsRef.current * dt;
      let nextVel = velSlotPerMsRef.current * Math.pow(RULER_COAST_DECAY_60, dt / 16.67);

      if (nextPos <= minSlot) {
        nextPos = minSlot;
        nextVel = 0;
      } else if (nextPos >= maxSlot) {
        nextPos = maxSlot;
        nextVel = 0;
      }

      posSlotRef.current = nextPos;
      velSlotPerMsRef.current = nextVel;
      updateDom(nextPos, true);

      if (Math.abs(nextVel) < 0.0005) {
        rafIdRef.current = null;
        isAnimatingRef.current = false;
        const snapped = resolveWaterRulerMagneticSlot(
          posSlotRef.current,
          vesselCapsRef.current,
          min,
          step,
          RULER_VESSEL_SNAP_SLOTS
        );
        glideToSlot(snapped.slot, snapped.ml, RULER_SETTLE_MS);
        return;
      }
      rafIdRef.current = requestAnimationFrame(coastFrame);
    };
    rafIdRef.current = requestAnimationFrame(coastFrame);
  };

  const registerVesselNode = useMemo(
    () => (idx: number, el: HTMLButtonElement | null) => {
      if (el) {
        vesselNodesRef.current.set(idx, el);
        if (idx === lastActiveVesselIdxRef.current) {
          el.style.color = 'var(--t-water)';
          el.style.opacity = '1';
          el.style.transform = 'translateX(-50%) scale(1.06)';
        }
      } else {
        vesselNodesRef.current.delete(idx);
      }
    },
    []
  );

  const handleVesselButtonClick = useMemo(
    () => (idx: number) => {
      if (performance.now() < suppressClickUntilRef.current) return;
      const vessel = vesselsRef.current[idx];
      if (!vessel) return;
      triggerKeyHaptic('fn');
      glideToSlot(idx, vessel.capacityMl, RULER_GLIDE_MS);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [min, safeMax, step]
  );

  useEffect(() => {
    const exactIdx = findExactVesselIdx(clampedValue);
    const exactVessel = exactIdx !== null ? vesselsRef.current[exactIdx] ?? null : null;
    if (!isDraggingRef.current && !isAnimatingRef.current) {
      const nextSlot = mlToWaterRulerSlot(clampedValue, vesselCapsRef.current, min);
      posSlotRef.current = nextSlot;
      lastCommittedRef.current = clampedValue;
      lastDisplayMlRef.current = clampedValue;
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(${(-nextSlot * VESSEL_SLOT_PX).toFixed(2)}px, 0, 0)`;
      }
      if (mlTextRef.current) {
        mlTextRef.current.textContent = String(clampedValue);
      }
      if (vesselBadgeRef.current) {
        vesselBadgeRef.current.textContent = exactVessel ? `· ${exactVessel.name}` : '\u00A0';
        vesselBadgeRef.current.style.opacity = exactVessel ? '1' : '0';
      }
      updateVesselNodeStyle(exactIdx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clampedValue, min, safeMax, step, capacitiesKey]);

  useEffect(() => {
    return () => {
      stopAnimation();
    };
  }, []);

  const handlePointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    stopAnimation();
    const vesselBtn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-vessel-slot]');
    const downIdx = vesselBtn ? Number(vesselBtn.dataset.vesselSlot) : null;
    isDraggingRef.current = true;
    dragMetaRef.current = {
      pointerId: e.pointerId,
      captured: false,
      moved: false,
      startX: e.clientX,
      startPosSlot: posSlotRef.current,
      downVesselIdx: downIdx !== null && Number.isFinite(downIdx) ? downIdx : null,
      samples: [{ x: e.clientX, ts: performance.now() }],
    };
  };

  const handlePointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    const st = dragMetaRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) < 4) return;
    if (!st.moved) {
      st.moved = true;
      st.captured = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    const rawSlot = st.startPosSlot - dx / VESSEL_SLOT_PX;
    let nextSlot = rawSlot;
    if (rawSlot < minSlot) {
      nextSlot = minSlot + (rawSlot - minSlot) * RULER_OVERSCROLL_FACTOR;
    } else if (rawSlot > maxSlot) {
      nextSlot = maxSlot + (rawSlot - maxSlot) * RULER_OVERSCROLL_FACTOR;
    }
    posSlotRef.current = nextSlot;

    const now = performance.now();
    st.samples.push({ x: e.clientX, ts: now });
    const cutoff = now - 80;
    while (st.samples.length > 2 && st.samples[0].ts < cutoff) {
      st.samples.shift();
    }

    updateDom(nextSlot, true);
  };

  const handlePointerEnd: React.PointerEventHandler<HTMLDivElement> = (e) => {
    const st = dragMetaRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragMetaRef.current = null;
    isDraggingRef.current = false;
    if (st.captured && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!st.moved) {
      if (st.downVesselIdx !== null) {
        const vessel = vesselsRef.current[st.downVesselIdx];
        if (vessel) {
          suppressClickUntilRef.current = performance.now() + 300;
          triggerKeyHaptic('fn');
          glideToSlot(st.downVesselIdx, vessel.capacityMl, RULER_GLIDE_MS);
        }
      }
      return;
    }

    suppressClickUntilRef.current = performance.now() + 260;
    const now = performance.now();
    const samples = st.samples;
    let velSlotPerMs = 0;
    if (samples.length >= 2) {
      const last = samples[samples.length - 1];
      const first = samples[0];
      if (now - last.ts < 80) {
        const dt = Math.max(8, last.ts - first.ts);
        const velPxPerMs = (last.x - first.x) / dt;
        velSlotPerMs = -velPxPerMs / VESSEL_SLOT_PX;
      }
    }
    startCoast(velSlotPerMs);
  };

  const handlePointerCancel: React.PointerEventHandler<HTMLDivElement> = (e) => {
    const st = dragMetaRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragMetaRef.current = null;
    isDraggingRef.current = false;
    if (st.captured && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const snapped = resolveWaterRulerMagneticSlot(
      posSlotRef.current,
      vesselCapsRef.current,
      min,
      step,
      RULER_VESSEL_SNAP_SLOTS
    );
    glideToSlot(snapped.slot, snapped.ml, RULER_SETTLE_MS);
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (delta === 0) return;
    e.preventDefault();
    const curMl = waterRulerSlotToMl(posSlotRef.current, vesselCapsRef.current, min, step);
    const nextMl = snapWaterMl(curMl + (delta > 0 ? step : -step), min, safeMax, step);
    triggerKeyHaptic('key');
    glideToSlot(mlToWaterRulerSlot(nextMl, vesselCapsRef.current, min), nextMl, 120);
  };

  const initialVesselIdx = findExactVesselIdx(clampedValue);
  const initialVessel = initialVesselIdx !== null ? vessels[initialVesselIdx] ?? null : null;
  const initialOffsetPx = -initialSlot * VESSEL_SLOT_PX;

  return (
    <div
      data-no-sheet-drag="true"
      data-no-page-swipe="true"
      className="t-card-muted rounded-2xl px-2 py-2 space-y-1.5 select-none tabular-nums"
    >
      <div className="flex items-baseline justify-center gap-1 leading-none min-h-[28px]">
        <span
          ref={mlTextRef}
          className="text-[28px] font-black leading-none tracking-tight"
          style={{ color: 'var(--t-water)' }}
        >
          {clampedValue}
        </span>
        <span className="text-xs font-bold opacity-60">ml</span>
        <span
          ref={vesselBadgeRef}
          className="text-xs font-bold transition-opacity duration-100 whitespace-nowrap"
          style={{
            color: 'var(--t-water)',
            opacity: initialVessel ? 1 : 0,
          }}
        >
          {initialVessel ? `· ${initialVessel.name}` : '\u00A0'}
        </span>
      </div>

      <div
        ref={sliderRef}
        role="slider"
        aria-label="饮水量"
        aria-valuemin={min}
        aria-valuemax={safeMax}
        aria-valuenow={clampedValue}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerCancel}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            triggerKeyHaptic('key');
            const curMl = waterRulerSlotToMl(posSlotRef.current, vesselCapsRef.current, min, step);
            const nextMl = snapWaterMl(curMl + (e.shiftKey ? step * 5 : step), min, safeMax, step);
            glideToSlot(mlToWaterRulerSlot(nextMl, vesselCapsRef.current, min), nextMl, 120);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            triggerKeyHaptic('key');
            const curMl = waterRulerSlotToMl(posSlotRef.current, vesselCapsRef.current, min, step);
            const nextMl = snapWaterMl(curMl - (e.shiftKey ? step * 5 : step), min, safeMax, step);
            glideToSlot(mlToWaterRulerSlot(nextMl, vesselCapsRef.current, min), nextMl, 120);
          }
        }}
        className="relative h-[56px] overflow-hidden cursor-ew-resize"
        style={{
          touchAction: 'none',
          maskImage:
            'linear-gradient(to right, transparent 0%, #000 15%, #000 85%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, #000 15%, #000 85%, transparent 100%)',
        }}
      >
        <RulerTrack
          vessels={vessels}
          trackRef={trackRef}
          initialOffsetPx={initialOffsetPx}
          onVesselButtonClick={handleVesselButtonClick}
          registerVesselNode={registerVesselNode}
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[2.5px] h-[22px] rounded-full"
          style={{
            backgroundColor: 'var(--t-water)',
            boxShadow: '0 0 8px color-mix(in srgb, var(--t-water) 55%, transparent)',
          }}
        />
      </div>
    </div>
  );
};

interface SleepArcDialProps {
  bedTime: string;
  wakeTime: string;
  bedPrefix: '昨晚' | '今日';
  durationMainText: string;
  durationUnitText?: string;
  statusLabel: string;
  statusStyle: React.CSSProperties;
  targetText?: string;
  onChangeTimes: (nextBed: string, nextWake: string) => void;
  onTapBedTime: () => void;
  onTapWakeTime: () => void;
}

const DIAL_SIZE = 220;
const DIAL_CX = 110;
const DIAL_CY = 110;
const DIAL_R = 82;
const DIAL_STROKE = 18;
const HANDLE_R = 12.5;
const HANDLE_HIT_R = 30;
const HOUR_TICKS = Array.from({ length: 24 }, (_, i) => i);
const CARDINALS: Array<{ hour: number; label: string }> = [
  { hour: 0, label: '00' },
  { hour: 6, label: '06' },
  { hour: 12, label: '12' },
  { hour: 18, label: '18' },
];

type ArcDragMode = 'bed' | 'wake' | 'arc';

export const SleepArcDial: React.FC<SleepArcDialProps> = ({
  bedTime,
  wakeTime,
  bedPrefix,
  durationMainText,
  durationUnitText,
  statusLabel,
  statusStyle,
  targetText,
  onChangeTimes,
  onTapBedTime,
  onTapWakeTime,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeDrag, setActiveDrag] = useState<ArcDragMode | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    mode: ArcDragMode;
    startAngleDeg: number;
    startBedMin: number;
    startWakeMin: number;
    lastBedMin: number;
    lastWakeMin: number;
  } | null>(null);

  const bedMin = parseTimeStrSafe(bedTime, 23 * 60);
  const wakeMin = parseTimeStrSafe(wakeTime, 7 * 60);
  const bedDeg = minutesToDialAngleDeg(bedMin);
  const wakeDeg = minutesToDialAngleDeg(wakeMin);
  const bedPos = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R, bedDeg);
  const wakePos = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R, wakeDeg);
  const arc = describeSleepArcPath(DIAL_CX, DIAL_CY, DIAL_R, bedDeg, wakeDeg);

  const getPointerInSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * DIAL_SIZE;
    const y = ((clientY - rect.top) / rect.height) * DIAL_SIZE;
    return { x, y, dx: x - DIAL_CX, dy: y - DIAL_CY };
  };

  const handlePointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const pt = getPointerInSvg(e.clientX, e.clientY);
    if (!pt) return;

    const distBed = Math.hypot(pt.x - bedPos.x, pt.y - bedPos.y);
    const distWake = Math.hypot(pt.x - wakePos.x, pt.y - wakePos.y);
    const distCenter = Math.hypot(pt.dx, pt.dy);
    const angleDeg = pointerToDialAngleDeg(pt.dx, pt.dy);

    let mode: ArcDragMode | null = null;
    if (distBed <= HANDLE_HIT_R && distBed <= distWake) {
      mode = 'bed';
    } else if (distWake <= HANDLE_HIT_R) {
      mode = 'wake';
    } else if (
      distCenter >= DIAL_R - DIAL_STROKE * 1.1 &&
      distCenter <= DIAL_R + DIAL_STROKE * 1.1 &&
      isAngleWithinClockwiseArc(angleDeg, bedDeg, wakeDeg, 6)
    ) {
      mode = 'arc';
    }

    if (!mode) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      mode,
      startAngleDeg: angleDeg,
      startBedMin: bedMin,
      startWakeMin: wakeMin,
      lastBedMin: bedMin,
      lastWakeMin: wakeMin,
    };
    setActiveDrag(mode);
  };

  const handlePointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const pt = getPointerInSvg(e.clientX, e.clientY);
    if (!pt) return;
    const angleDeg = pointerToDialAngleDeg(pt.dx, pt.dy);

    let nextBed = st.lastBedMin;
    let nextWake = st.lastWakeMin;

    if (st.mode === 'bed') {
      const cand = dialAngleDegToMinutes(angleDeg, 5);
      nextBed = clampSleepArcEndpoint('bed', cand, st.startWakeMin, 15, 18 * 60);
      nextWake = st.startWakeMin;
    } else if (st.mode === 'wake') {
      const cand = dialAngleDegToMinutes(angleDeg, 5);
      nextWake = clampSleepArcEndpoint('wake', cand, st.startBedMin, 15, 18 * 60);
      nextBed = st.startBedMin;
    } else {
      const deltaDeg = ((angleDeg - st.startAngleDeg + 540) % 360) - 180;
      const deltaMin = (deltaDeg / 360) * 1440;
      const shifted = shiftSleepInterval(st.startBedMin, st.startWakeMin, deltaMin, 5);
      nextBed = shifted.bedMin;
      nextWake = shifted.wakeMin;
    }

    if (nextBed !== st.lastBedMin || nextWake !== st.lastWakeMin) {
      st.lastBedMin = nextBed;
      st.lastWakeMin = nextWake;
      triggerKeyHaptic('key');
      onChangeTimes(formatMinutesToTimeStr(nextBed), formatMinutesToTimeStr(nextWake));
    }
  };

  const handlePointerEnd: React.PointerEventHandler<SVGSVGElement> = (e) => {
    const st = dragStateRef.current;
    if (st && st.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setActiveDrag(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <div className="space-y-2 tabular-nums">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onTapBedTime}
          className="t-input rounded-2xl px-3 py-2 text-left flex items-center justify-between gap-2 active:scale-[0.98] transition"
        >
          <div className="min-w-0">
            <div className="text-[10px] opacity-60 leading-none">入睡 · {bedPrefix}</div>
            <div className="text-base font-black leading-tight mt-1">{bedTime}</div>
          </div>
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
              color: 'var(--t-sleep)',
            }}
          >
            <Moon className="w-3.5 h-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={onTapWakeTime}
          className="t-input rounded-2xl px-3 py-2 text-left flex items-center justify-between gap-2 active:scale-[0.98] transition"
        >
          <div className="min-w-0">
            <div className="text-[10px] opacity-60 leading-none">醒来 · 当日</div>
            <div className="text-base font-black leading-tight mt-1">{wakeTime}</div>
          </div>
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-fat) 18%, transparent)',
              color: 'var(--t-fat)',
            }}
          >
            <Sun className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      <div className="relative flex items-center justify-center py-0.5">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
          data-no-sheet-drag="true"
          data-no-page-swipe="true"
          role="slider"
          aria-label="睡眠时段"
          aria-valuetext={`${bedTime} 至 ${wakeTime}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="w-[196px] h-[196px] sm:w-[212px] sm:h-[212px] mx-auto select-none cursor-grab active:cursor-grabbing"
          style={{ touchAction: 'none' }}
        >
          <circle
            cx={DIAL_CX}
            cy={DIAL_CY}
            r={DIAL_R}
            fill="none"
            stroke="var(--t-border)"
            strokeWidth={DIAL_STROKE}
            opacity="0.7"
          />
          <circle
            cx={DIAL_CX}
            cy={DIAL_CY}
            r={DIAL_R}
            fill="none"
            stroke="var(--t-card-muted)"
            strokeWidth={DIAL_STROKE - 2}
          />

          {HOUR_TICKS.map((hour) => {
            const ang = (hour / 24) * 360;
            const isMajor = hour % 6 === 0;
            const outer = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R - DIAL_STROKE / 2 - 4, ang);
            const inner = polarToCartesian(
              DIAL_CX,
              DIAL_CY,
              DIAL_R - DIAL_STROKE / 2 - (isMajor ? 10 : 7),
              ang
            );
            return (
              <line
                key={hour}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke="var(--t-text-muted)"
                strokeWidth={isMajor ? 1.8 : 1}
                strokeLinecap="round"
                opacity={isMajor ? 0.65 : 0.32}
              />
            );
          })}

          {CARDINALS.map(({ hour, label }) => {
            const pos = polarToCartesian(DIAL_CX, DIAL_CY, DIAL_R - DIAL_STROKE / 2 - 19, (hour / 24) * 360);
            return (
              <text
                key={label}
                x={pos.x}
                y={pos.y + 3}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill="var(--t-text-muted)"
                opacity="0.85"
              >
                {label}
              </text>
            );
          })}

          {arc.d && (
            <path
              d={arc.d}
              fill="none"
              stroke="var(--t-sleep)"
              strokeWidth={DIAL_STROKE}
              strokeLinecap="round"
              opacity={activeDrag === 'arc' ? 0.96 : 0.88}
            />
          )}

          {/* Bedtime handle */}
          <g
            transform={`translate(${bedPos.x.toFixed(2)}, ${bedPos.y.toFixed(2)}) scale(${activeDrag === 'bed' ? 1.15 : 1})`}
            style={{ filter: 'drop-shadow(0 2px 5px rgba(0,0,0,0.22))' }}
          >
            <circle
              r={HANDLE_R}
              fill="var(--t-modal-bg)"
              stroke="var(--t-sleep)"
              strokeWidth="2.5"
            />
            <g transform="translate(-6.5, -6.5) scale(0.54)" style={{ color: 'var(--t-sleep)' }}>
              <path
                d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                fill="currentColor"
              />
            </g>
          </g>

          {/* Wake handle */}
          <g
            transform={`translate(${wakePos.x.toFixed(2)}, ${wakePos.y.toFixed(2)}) scale(${activeDrag === 'wake' ? 1.15 : 1})`}
            style={{ filter: 'drop-shadow(0 2px 5px rgba(0,0,0,0.22))' }}
          >
            <circle
              r={HANDLE_R}
              fill="var(--t-modal-bg)"
              stroke="var(--t-fat)"
              strokeWidth="2.5"
            />
            <g transform="translate(-6.5, -6.5) scale(0.54)" style={{ color: 'var(--t-fat)' }}>
              <circle cx="12" cy="12" r="4.5" fill="currentColor" />
              <path
                d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1">
          <div className="flex items-baseline gap-0.5 leading-none">
            <span
              className="text-[28px] font-black tracking-tight"
              style={{ color: 'var(--t-sleep)' }}
            >
              {durationMainText}
            </span>
            {durationUnitText && (
              <span className="text-xs font-bold opacity-65">{durationUnitText}</span>
            )}
          </div>
          <span
            className="text-[10px] font-extrabold px-2 py-0.5 rounded-full leading-none"
            style={statusStyle}
          >
            {statusLabel}
          </span>
          {targetText && <span className="text-[9.5px] font-semibold opacity-50">{targetText}</span>}
        </div>
      </div>
    </div>
  );
};

const URINE_LEVELS: UrineColorLevel[] = [1, 2, 3, 4, 5, 6, 7, 8];

const URINE_STATUS_BADGE: Record<
  'hydrated' | 'mild_dry' | 'dehydrated' | 'alert',
  { label: string; style: React.CSSProperties }
> = {
  hydrated: {
    label: '水分充足',
    style: { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' },
  },
  mild_dry: {
    label: '略偏干',
    style: {
      backgroundColor: 'color-mix(in srgb, var(--t-fat) 16%, transparent)',
      color: 'var(--t-fat)',
    },
  },
  dehydrated: {
    label: '偏浓缩',
    style: {
      backgroundColor: 'color-mix(in srgb, var(--t-fat) 24%, transparent)',
      color: 'var(--t-fat)',
    },
  },
  alert: {
    label: '需留意',
    style: { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' },
  },
};

interface UrineColorScrubberProps {
  value: UrineColorLevel;
  onChange: (lvl: UrineColorLevel) => void;
}

export const UrineColorScrubber: React.FC<UrineColorScrubberProps> = ({ value, onChange }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activePtrRef = useRef<number | null>(null);
  const lastValRef = useRef<UrineColorLevel>(value);
  lastValRef.current = value;

  const meta = URINE_COLOR_META[value];
  const badge = URINE_STATUS_BADGE[meta.status];

  const selectFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    const next = pointerRatioToDiscreteLevel(ratio, 1, 8) as UrineColorLevel;
    if (next !== lastValRef.current) {
      lastValRef.current = next;
      triggerKeyHaptic('key');
      onChange(next);
    }
  };

  return (
    <div className="space-y-2.5 tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-full border border-black/15 shrink-0 shadow-sm transition-colors"
            style={{ backgroundColor: meta.swatch }}
          />
          <span className="text-sm font-black truncate">
            {value}级 · {meta.label}
          </span>
        </div>
        <span
          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 leading-none"
          style={badge.style}
        >
          {badge.label}
        </span>
      </div>

      <div
        ref={trackRef}
        data-no-sheet-drag="true"
        data-no-page-swipe="true"
        role="slider"
        aria-label="尿液色卡"
        aria-valuemin={1}
        aria-valuemax={8}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={(e) => {
          activePtrRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          selectFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (activePtrRef.current !== e.pointerId) return;
          selectFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (activePtrRef.current === e.pointerId) {
            activePtrRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={(e) => {
          if (activePtrRef.current === e.pointerId) activePtrRef.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (value < 8) {
              triggerKeyHaptic('key');
              onChange((value + 1) as UrineColorLevel);
            }
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (value > 1) {
              triggerKeyHaptic('key');
              onChange((value - 1) as UrineColorLevel);
            }
          }
        }}
        className="grid grid-cols-8 gap-0.5 h-11 rounded-2xl p-1 t-card-muted select-none cursor-ew-resize"
        style={{ touchAction: 'none' }}
      >
        {URINE_LEVELS.map((lvl) => {
          const item = URINE_COLOR_META[lvl];
          const active = value === lvl;
          return (
            <div
              key={lvl}
              className="relative flex items-center justify-center rounded-xl text-[11px] font-black transition-transform duration-150"
              style={{
                backgroundColor: item.swatch,
                color: lvl >= 6 ? '#FFFFFF' : '#2E2614',
                transform: active ? 'scale(1.06)' : undefined,
                zIndex: active ? 2 : 1,
                boxShadow: active
                  ? '0 0 0 2px var(--t-accent), 0 3px 8px rgba(0,0,0,0.22)'
                  : 'inset 0 0 0 1px rgba(0,0,0,0.08)',
              }}
            >
              {lvl}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const BRISTOL_LEVELS: BristolType[] = [1, 2, 3, 4, 5, 6, 7];

function getBristolPill(bt: BristolType): { label: string; style: React.CSSProperties } {
  if (bt <= 2) {
    return {
      label: '偏干',
      style: {
        backgroundColor: 'color-mix(in srgb, var(--t-fat) 18%, transparent)',
        color: 'var(--t-fat)',
      },
    };
  }
  if (bt <= 5) {
    return {
      label: '理想',
      style: { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' },
    };
  }
  if (bt === 6) {
    return {
      label: '偏稀',
      style: {
        backgroundColor: 'color-mix(in srgb, var(--t-fat) 22%, transparent)',
        color: 'var(--t-fat)',
      },
    };
  }
  return {
    label: '水样',
    style: { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' },
  };
}

export const BristolGlyph: React.FC<{ type: BristolType; className?: string }> = ({
  type,
  className = 'w-14 h-6 shrink-0',
}) => {
  switch (type) {
    case 1:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <circle cx="8" cy="10" r="3.6" fill="currentColor" opacity="0.88" />
          <circle cx="19" cy="7.5" r="3.2" fill="currentColor" opacity="0.88" />
          <circle cx="29" cy="12" r="3.4" fill="currentColor" opacity="0.88" />
          <circle cx="40" cy="9" r="3.3" fill="currentColor" opacity="0.88" />
        </svg>
      );
    case 2:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <circle cx="11" cy="10" r="4.8" fill="currentColor" opacity="0.88" />
          <circle cx="19.5" cy="9.2" r="5" fill="currentColor" opacity="0.88" />
          <circle cx="28.5" cy="10.8" r="5" fill="currentColor" opacity="0.88" />
          <circle cx="37" cy="9.8" r="4.6" fill="currentColor" opacity="0.88" />
        </svg>
      );
    case 3:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <rect x="4" y="5" width="40" height="10" rx="5" fill="currentColor" opacity="0.88" />
          <path d="M16 6.2 L19 13.8 M29 6.2 L26 13.8" stroke="var(--t-card-bg)" strokeWidth="1.5" />
        </svg>
      );
    case 4:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <path
            d="M5 12 C13 4.5, 35 4.5, 43 10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            opacity="0.92"
          />
        </svg>
      );
    case 5:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <rect x="4" y="5.5" width="11.5" height="8.5" rx="4.2" fill="currentColor" opacity="0.86" />
          <rect x="18" y="6.5" width="12" height="7.5" rx="3.7" fill="currentColor" opacity="0.86" />
          <rect x="32.5" y="5.5" width="11.5" height="8.5" rx="4.2" fill="currentColor" opacity="0.86" />
        </svg>
      );
    case 6:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <path
            d="M4 13 Q9.5 5.5 15 10 Q20 4 25.5 11.5 Q31 5.5 36.5 11.5 Q40.5 7 44 13"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.84"
          />
        </svg>
      );
    case 7:
      return (
        <svg viewBox="0 0 48 20" className={className}>
          <path
            d="M4 9.5 Q10.5 5 17 9.5 T30 9.5 T44 9.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.88"
          />
          <path
            d="M8 14.5 Q16 12 24 14.5 T40 14.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity="0.55"
          />
        </svg>
      );
  }
};

interface BristolScaleScrubberProps {
  value: BristolType;
  onChange: (bt: BristolType) => void;
}

export const BristolScaleScrubber: React.FC<BristolScaleScrubberProps> = ({ value, onChange }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activePtrRef = useRef<number | null>(null);
  const lastValRef = useRef<BristolType>(value);
  lastValRef.current = value;

  const meta = BRISTOL_SCALE_META[value];
  const pill = getBristolPill(value);

  const selectFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    const next = pointerRatioToDiscreteLevel(ratio, 1, 7) as BristolType;
    if (next !== lastValRef.current) {
      lastValRef.current = next;
      triggerKeyHaptic('key');
      onChange(next);
    }
  };

  return (
    <div className="space-y-2.5 tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-16 h-9 rounded-xl t-card flex items-center justify-center shrink-0"
            style={{ color: 'var(--t-text-primary)' }}
          >
            <BristolGlyph type={value} />
          </div>
          <span className="text-sm font-black truncate">{meta.label}</span>
        </div>
        <span
          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 leading-none"
          style={pill.style}
        >
          {pill.label}
        </span>
      </div>

      <div
        ref={trackRef}
        data-no-sheet-drag="true"
        data-no-page-swipe="true"
        role="slider"
        aria-label="布里斯托分型"
        aria-valuemin={1}
        aria-valuemax={7}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={(e) => {
          activePtrRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          selectFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (activePtrRef.current !== e.pointerId) return;
          selectFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (activePtrRef.current === e.pointerId) {
            activePtrRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={(e) => {
          if (activePtrRef.current === e.pointerId) activePtrRef.current = null;
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (value < 7) {
              triggerKeyHaptic('key');
              onChange((value + 1) as BristolType);
            }
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (value > 1) {
              triggerKeyHaptic('key');
              onChange((value - 1) as BristolType);
            }
          }
        }}
        className="relative grid grid-cols-7 h-10 p-0.5 rounded-xl t-card-muted select-none cursor-ew-resize"
        style={{ touchAction: 'none' }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 rounded-lg t-seg-thumb"
          style={{
            width: 'calc((100% - 4px) / 7)',
            transform: `translate3d(${(value - 1) * 100}%, 0, 0)`,
            transition: activePtrRef.current !== null ? 'none' : 'transform 180ms cubic-bezier(0.32, 0.72, 0, 1)',
            willChange: 'transform',
          }}
        />
        {BRISTOL_LEVELS.map((bt) => {
          const active = value === bt;
          return (
            <div
              key={bt}
              className="relative z-10 flex items-center justify-center text-xs font-extrabold transition-colors"
              style={{ color: active ? 'var(--t-accent-fg)' : undefined, opacity: active ? 1 : 0.65 }}
            >
              {bt}
            </div>
          );
        })}
      </div>
    </div>
  );
};
