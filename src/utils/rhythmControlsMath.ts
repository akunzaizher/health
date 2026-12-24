const MINUTES_PER_DAY = 1440;
const TIME_HM_RE = /^(\d{1,2}):(\d{1,2})$/;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function normalizeMinutesOfDay(minutes: number): number {
  if (!Number.isFinite(minutes)) return 0;
  return mod(Math.round(minutes), MINUTES_PER_DAY);
}

export function normalizeAngleDeg(angleDeg: number): number {
  if (!Number.isFinite(angleDeg)) return 0;
  return mod(angleDeg, 360);
}

export function parseTimeStrSafe(timeStr: string, fallbackMin = 0): number {
  const m = typeof timeStr === 'string' ? timeStr.trim().match(TIME_HM_RE) : null;
  if (!m) return normalizeMinutesOfDay(fallbackMin);
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return hh * 60 + mm;
}

export function formatMinutesToTimeStr(minutes: number): string {
  const norm = normalizeMinutesOfDay(minutes);
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * 00:00 maps to top (0 deg), progressing clockwise:
 * 06:00 -> 90 deg, 12:00 -> 180 deg, 18:00 -> 270 deg.
 */
export function minutesToDialAngleDeg(minutes: number): number {
  const norm = normalizeMinutesOfDay(minutes);
  return (norm / MINUTES_PER_DAY) * 360;
}

export function dialAngleDegToMinutes(angleDeg: number, stepMin = 5): number {
  const normAngle = normalizeAngleDeg(angleDeg);
  const safeStep = Math.max(1, Math.round(stepMin));
  const rawMin = (normAngle / 360) * MINUTES_PER_DAY;
  const snapped = Math.round(rawMin / safeStep) * safeStep;
  return mod(snapped, MINUTES_PER_DAY);
}

export function pointerToDialAngleDeg(dx: number, dy: number): number {
  return normalizeAngleDeg((Math.atan2(dy, dx) * 180) / Math.PI + 90);
}

export function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.sin(rad),
    y: cy - r * Math.cos(rad),
  };
}

export function describeSleepArcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): { d: string; sweepDeg: number } {
  const s = normalizeAngleDeg(startDeg);
  const e = normalizeAngleDeg(endDeg);
  let sweepDeg = mod(e - s, 360);
  if (sweepDeg < 0.5) {
    return { d: '', sweepDeg: 0 };
  }
  if (sweepDeg >= 359.5) {
    sweepDeg = 359.5;
  }
  const effectiveEnd = normalizeAngleDeg(s + sweepDeg);
  const start = polarToCartesian(cx, cy, r, s);
  const end = polarToCartesian(cx, cy, r, effectiveEnd);
  const largeArcFlag = sweepDeg > 180 ? 1 : 0;
  const d = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  return { d, sweepDeg };
}

export function isAngleWithinClockwiseArc(
  angleDeg: number,
  startDeg: number,
  endDeg: number,
  padDeg = 4
): boolean {
  const a = normalizeAngleDeg(angleDeg);
  const s = normalizeAngleDeg(startDeg - padDeg);
  const totalSweep = mod(endDeg - startDeg, 360) + padDeg * 2;
  if (totalSweep >= 360) return true;
  const rel = mod(a - s, 360);
  return rel <= totalSweep;
}

function circularDistanceMin(a: number, b: number): number {
  const diff = Math.abs(mod(a, MINUTES_PER_DAY) - mod(b, MINUTES_PER_DAY));
  return Math.min(diff, MINUTES_PER_DAY - diff);
}

/**
 * Clamps a dragged bed or wake handle so clockwise duration stays within
 * [minDurationMin, maxDurationMin] without inverting or teleporting across 00:00.
 */
export function clampSleepArcEndpoint(
  movingHandle: 'bed' | 'wake',
  candidateMin: number,
  anchorMin: number,
  minDurationMin = 15,
  maxDurationMin = 18 * 60
): number {
  const cand = normalizeMinutesOfDay(candidateMin);
  const anchor = normalizeMinutesOfDay(anchorMin);
  const dur =
    movingHandle === 'bed'
      ? mod(anchor - cand, MINUTES_PER_DAY)
      : mod(cand - anchor, MINUTES_PER_DAY);

  if (dur >= minDurationMin && dur <= maxDurationMin) {
    return cand;
  }

  const minBound =
    movingHandle === 'bed'
      ? mod(anchor - minDurationMin, MINUTES_PER_DAY)
      : mod(anchor + minDurationMin, MINUTES_PER_DAY);
  const maxBound =
    movingHandle === 'bed'
      ? mod(anchor - maxDurationMin, MINUTES_PER_DAY)
      : mod(anchor + maxDurationMin, MINUTES_PER_DAY);

  return circularDistanceMin(cand, minBound) <= circularDistanceMin(cand, maxBound)
    ? minBound
    : maxBound;
}

export function shiftSleepInterval(
  bedMin: number,
  wakeMin: number,
  deltaMin: number,
  stepMin = 5
): { bedMin: number; wakeMin: number } {
  const safeStep = Math.max(1, Math.round(stepMin));
  const snappedDelta = Math.round(deltaMin / safeStep) * safeStep;
  return {
    bedMin: mod(Math.round(bedMin) + snappedDelta, MINUTES_PER_DAY),
    wakeMin: mod(Math.round(wakeMin) + snappedDelta, MINUTES_PER_DAY),
  };
}

export function snapWaterMl(rawMl: number, min = 25, max = 1000, step = 25): number {
  if (!Number.isFinite(rawMl)) return min;
  const safeStep = Math.max(1, Math.round(step));
  const safeMin = Math.round(min);
  const safeMax = Math.max(safeMin, Math.round(max));
  const clamped = Math.min(safeMax, Math.max(safeMin, rawMl));
  const snapped = Math.round(clamped / safeStep) * safeStep;
  return Math.min(safeMax, Math.max(safeMin, snapped));
}

export const WATER_RULER_MIN_OFFSET_SLOTS = 0.8;
export const WATER_RULER_SUBDIVISIONS = 5;

/**
 * Piecewise-linear mapping from volume (ml) to equidistant vessel slot coordinates.
 * Slot `0`..`n-1` are the preset vessels; `[-0.8, 0)` covers `[minMl, firstVessel)`.
 */
export function mlToWaterRulerSlot(
  ml: number,
  vesselCapacities: readonly number[],
  minMl = 10
): number {
  if (vesselCapacities.length === 0) return 0;
  const firstCap = vesselCapacities[0];
  const lastIndex = vesselCapacities.length - 1;
  const lastCap = vesselCapacities[lastIndex];
  const safeMl = Number.isFinite(ml) ? Math.max(minMl, Math.min(lastCap, ml)) : firstCap;

  if (safeMl <= firstCap) {
    const span = Math.max(1, firstCap - minMl);
    return -WATER_RULER_MIN_OFFSET_SLOTS + ((safeMl - minMl) / span) * WATER_RULER_MIN_OFFSET_SLOTS;
  }
  if (safeMl >= lastCap) {
    return lastIndex;
  }
  for (let i = 0; i < lastIndex; i++) {
    const a = vesselCapacities[i];
    const b = vesselCapacities[i + 1];
    if (safeMl >= a && safeMl <= b) {
      return i + (safeMl - a) / Math.max(1, b - a);
    }
  }
  return lastIndex;
}

/**
 * Inverse piecewise-linear mapping from equidistant vessel slot to snapped volume (ml).
 */
export function waterRulerSlotToMl(
  slot: number,
  vesselCapacities: readonly number[],
  minMl = 10,
  step = 10
): number {
  if (vesselCapacities.length === 0) return minMl;
  const firstCap = vesselCapacities[0];
  const lastIndex = vesselCapacities.length - 1;
  const lastCap = vesselCapacities[lastIndex];
  const clamped = Number.isFinite(slot)
    ? Math.max(-WATER_RULER_MIN_OFFSET_SLOTS, Math.min(lastIndex, slot))
    : 0;

  if (clamped <= 0) {
    const ratio = (clamped + WATER_RULER_MIN_OFFSET_SLOTS) / WATER_RULER_MIN_OFFSET_SLOTS;
    return snapWaterMl(minMl + ratio * (firstCap - minMl), minMl, lastCap, step);
  }
  if (clamped >= lastIndex) {
    return lastCap;
  }
  const idx = Math.floor(clamped);
  const frac = clamped - idx;
  if (frac < 1e-6) return vesselCapacities[idx];
  if (1 - frac < 1e-6) return vesselCapacities[idx + 1];
  const raw = vesselCapacities[idx] + frac * (vesselCapacities[idx + 1] - vesselCapacities[idx]);
  return snapWaterMl(raw, minMl, lastCap, step);
}

/**
 * Snaps a slot position magnetically to a preset vessel when within `vesselSnapThresholdSlots`,
 * otherwise snaps smoothly to the nearest `step` ml increment inside that interval.
 */
export function resolveWaterRulerMagneticSlot(
  slot: number,
  vesselCapacities: readonly number[],
  minMl = 10,
  step = 10,
  vesselSnapThresholdSlots = 0.18
): { slot: number; ml: number; vesselIndex: number | null } {
  if (vesselCapacities.length === 0) {
    return { slot: 0, ml: minMl, vesselIndex: null };
  }
  const lastIndex = vesselCapacities.length - 1;
  const clamped = Number.isFinite(slot)
    ? Math.max(-WATER_RULER_MIN_OFFSET_SLOTS, Math.min(lastIndex, slot))
    : 0;

  const nearestIdx = Math.round(clamped);
  if (
    nearestIdx >= 0 &&
    nearestIdx <= lastIndex &&
    Math.abs(clamped - nearestIdx) <= vesselSnapThresholdSlots
  ) {
    return {
      slot: nearestIdx,
      ml: vesselCapacities[nearestIdx],
      vesselIndex: nearestIdx,
    };
  }

  const snappedMl = waterRulerSlotToMl(clamped, vesselCapacities, minMl, step);
  const exactIdx = vesselCapacities.indexOf(snappedMl);
  return {
    slot: mlToWaterRulerSlot(snappedMl, vesselCapacities, minMl),
    ml: snappedMl,
    vesselIndex: exactIdx >= 0 ? exactIdx : null,
  };
}

export function pointerRatioToDiscreteLevel(ratio: number, min: number, max: number): number {
  const safeMin = Math.round(min);
  const safeMax = Math.max(safeMin, Math.round(max));
  if (!Number.isFinite(ratio)) return safeMin;
  const clamped = Math.min(1, Math.max(0, ratio));
  const buckets = safeMax - safeMin + 1;
  return Math.min(safeMax, safeMin + Math.floor(clamped * buckets));
}

export function msUntilNextMinute(nowMs = Date.now()): number {
  return 60_000 - mod(Math.floor(nowMs), 60_000) + 50;
}
