import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Delete, Keyboard } from 'lucide-react';
import { getBirthDateBounds, MAX_SELECTABLE_AGE } from '../utils/nutrition';
import {
  getCanonicalInfiniteScrollTop,
  getInfiniteWheelCopyCount,
  recenterInfiniteScrollTop,
  resolveInfiniteWheelIndex,
} from '../utils/infiniteWheelMath';
import { GestureSheet } from './GestureSheet';

const WHEEL_ITEM_H = 36;
const WHEEL_VISIBLE_ROWS = 5;
const WHEEL_VIEWPORT_H = WHEEL_ITEM_H * WHEEL_VISIBLE_ROWS; // 180px
const WHEEL_PAD_Y = WHEEL_ITEM_H * 2; // 72px

interface InfiniteBirthWheelColumnProps {
  label: string;
  items: number[];
  value: number | null;
  fallbackValue: number;
  syncNonce: number;
  onChange: (val: number) => void;
}

/**
 * 无限上下循环滚动滚轮列（支持丝滑惯性无限循环 + 居中吸附 + 点击直达）
 */
const InfiniteBirthWheelColumn: React.FC<InfiniteBirthWheelColumnProps> = ({
  label,
  items,
  value,
  fallbackValue,
  syncNonce,
  onChange,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const isJumpingRef = useRef(false);
  const isTouchingRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const copies = useMemo(() => getInfiniteWheelCopyCount(items.length), [items.length]);
  const repeatedItems = useMemo(() => {
    const out: Array<{ val: number; flatIdx: number }> = [];
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < items.length; i++) {
        out.push({ val: items[i], flatIdx: c * items.length + i });
      }
    }
    return out;
  }, [copies, items]);

  const itemsSig = `${items.length}:${items[0] ?? ''}:${items[items.length - 1] ?? ''}`;

  // 初始化、切回滚轮模式或可选范围变化（如切换月份天数变化）时精准居中定位
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || items.length === 0) return;
    const targetVal = valueRef.current ?? fallbackValue;
    let idx = items.indexOf(targetVal);
    if (idx < 0) {
      // 找最接近的合法值
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < items.length; i++) {
        const diff = Math.abs(items[i] - targetVal);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      idx = bestIdx;
    }

    isJumpingRef.current = true;
    el.scrollTop = getCanonicalInfiniteScrollTop(idx, items.length, WHEEL_ITEM_H);
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        isJumpingRef.current = false;
      });
      void raf2;
    });
    return () => cancelAnimationFrame(raf1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncNonce, itemsSig]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const scheduleSnap = () => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      if (isTouchingRef.current) return;
      const el = scrollerRef.current;
      if (!el || items.length === 0) return;
      const { flatIndex, logicalIndex } = resolveInfiniteWheelIndex(
        el.scrollTop,
        items.length,
        WHEEL_ITEM_H
      );
      const targetTop = flatIndex * WHEEL_ITEM_H;
      if (Math.abs(el.scrollTop - targetTop) > 0.8) {
        el.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
      const nextVal = items[logicalIndex];
      if (nextVal !== undefined && nextVal !== valueRef.current) {
        onChangeRef.current(nextVal);
      }
    }, 105);
  };

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || isJumpingRef.current || items.length === 0) return;

    const recentered = recenterInfiniteScrollTop(el.scrollTop, items.length, WHEEL_ITEM_H);
    if (recentered !== null) {
      isJumpingRef.current = true;
      el.scrollTop = recentered;
      isJumpingRef.current = false;
    }

    const { logicalIndex } = resolveInfiniteWheelIndex(el.scrollTop, items.length, WHEEL_ITEM_H);
    const nextVal = items[logicalIndex];
    if (nextVal !== undefined && nextVal !== valueRef.current) {
      onChangeRef.current(nextVal);
    }

    if (!isTouchingRef.current) {
      scheduleSnap();
    }
  };

  const handleItemClick = (flatIdx: number, val: number) => {
    const el = scrollerRef.current;
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    if (!el) {
      onChangeRef.current(val);
      return;
    }
    const targetTop = flatIdx * WHEEL_ITEM_H;
    if (Math.abs(el.scrollTop - targetTop) < 1) {
      onChangeRef.current(val);
      return;
    }
    el.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  const isSelected = value !== null;

  return (
    <div className="t-card-muted rounded-2xl overflow-hidden">
      <div
        className="text-[10px] font-bold text-center py-1.5"
        style={{ borderBottom: '1px solid var(--t-border)', color: 'var(--t-text-secondary)' }}
      >
        {label}
      </div>
      <div className="relative" style={{ height: `${WHEEL_VIEWPORT_H}px` }}>
        {/* 居中高亮选中轨道 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-1.5 rounded-xl transition-opacity ${
            isSelected ? 't-btn-accent' : 't-pill-soft opacity-60'
          }`}
          style={{ top: `${WHEEL_PAD_Y}px`, height: `${WHEEL_ITEM_H}px` }}
        />
        <div
          ref={scrollerRef}
          data-sheet-scroll-body="true"
          data-no-sheet-drag="true"
          onScroll={handleScroll}
          onTouchStart={() => {
            isTouchingRef.current = true;
            if (snapTimerRef.current !== null) {
              window.clearTimeout(snapTimerRef.current);
              snapTimerRef.current = null;
            }
          }}
          onTouchEnd={() => {
            isTouchingRef.current = false;
            scheduleSnap();
          }}
          onTouchCancel={() => {
            isTouchingRef.current = false;
            scheduleSnap();
          }}
          className="relative z-10 h-full overflow-y-auto no-scrollbar px-1.5"
          style={{
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorY: 'contain',
            paddingTop: `${WHEEL_PAD_Y}px`,
            paddingBottom: `${WHEEL_PAD_Y}px`,
          }}
        >
          {repeatedItems.map(({ val, flatIdx }) => {
            const active = isSelected && value === val;
            return (
              <button
                key={flatIdx}
                type="button"
                onClick={() => handleItemClick(flatIdx, val)}
                className="w-full flex items-center justify-center rounded-xl text-xs tabular-nums transition-opacity select-none"
                style={{
                  height: `${WHEEL_ITEM_H}px`,
                  fontWeight: active ? 800 : 600,
                  color: active ? 'var(--t-accent-fg)' : 'var(--t-text-primary)',
                  opacity: active ? 1 : 0.68,
                }}
              >
                {val}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface BirthDatePickerModalProps {
  isOpen: boolean;
  value?: string; // YYYY-MM-DD
  todayStr: string; // YYYY-MM-DD
  fallbackAge?: number;
  onConfirm: (birthDate?: string) => void;
  onClose: () => void;
}

/**
 * 滚轮模式专属小图标（与键盘图标清晰区分）
 */
const WheelDialIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="2.5" width="14" height="15" rx="3.5" />
    <line x1="6.5" y1="6" x2="13.5" y2="6" strokeOpacity="0.45" />
    <rect x="5" y="8.2" width="10" height="3.6" rx="1.4" fill="currentColor" fillOpacity="0.24" />
    <line x1="6.5" y1="14" x2="13.5" y2="14" strokeOpacity="0.45" />
  </svg>
);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDate(iso?: string): { y: number; m: number; d: number } | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/**
 * 按 xxxx/xx/xx 规则将年/月/日三段拆分为可独立着色的片段，并定位光标位置：
 * - 从无开始输入：xxxx -> "xxxx/"；再输 xx -> "xxxx/xx/"；再输 xx -> "xxxx/xx/xx"
 * - 从滚轮带入部分预选：仅月 -> "/xx/"；仅日 -> "//xx"；年+日 -> "xxxx//xx"；月+日 -> "/xx/xx"
 * - 若某段存在错误，优先将光标停在该错误段末尾并标红，提示退格优先修正错误处；否则停在年->月->日首个未满槽位处。
 */
interface FormattedDateSegment {
  text: string;
  invalid?: boolean;
}

function buildFormattedDateSegments(
  y: string,
  m: string,
  d: string,
  invalidFlags: { y: boolean; m: boolean; d: boolean }
): { before: FormattedDateSegment[]; after: FormattedDateSegment[]; hasContent: boolean } {
  if (!y && !m && !d) {
    return { before: [], after: [], hasContent: false };
  }

  // 构建带错误标记的原始段列表
  const rawSegments: FormattedDateSegment[] = [];
  if (d) {
    if (y) rawSegments.push({ text: y, invalid: invalidFlags.y });
    rawSegments.push({ text: '/' });
    if (m) rawSegments.push({ text: m, invalid: invalidFlags.m });
    rawSegments.push({ text: '/' });
    rawSegments.push({ text: d, invalid: invalidFlags.d });
  } else if (m) {
    if (y) rawSegments.push({ text: y, invalid: invalidFlags.y });
    rawSegments.push({ text: '/' });
    rawSegments.push({ text: m, invalid: invalidFlags.m });
    if (m.length >= 2) rawSegments.push({ text: '/' });
  } else {
    rawSegments.push({ text: y, invalid: invalidFlags.y });
    if (y.length >= 4) rawSegments.push({ text: '/' });
  }

  const fullLen = rawSegments.reduce((acc, s) => acc + s.text.length, 0);

  // 光标优先级：1) 未输满的半截段 -> 2) 存在错误的完整段（年/月/日） -> 3) 按年->月->日首个待填槽位
  let cursorIdx = fullLen;
  if (y.length > 0 && y.length < 4) {
    cursorIdx = y.length;
  } else if (m.length === 1) {
    cursorIdx = y.length + 1 + 1;
  } else if (d.length === 1) {
    cursorIdx = fullLen;
  } else if (invalidFlags.y) {
    cursorIdx = y.length;
  } else if (invalidFlags.m) {
    cursorIdx = y.length + 1 + m.length;
  } else if (invalidFlags.d) {
    cursorIdx = fullLen;
  } else if (y.length < 4) {
    cursorIdx = y.length;
  } else if (m.length < 2) {
    cursorIdx = y.length + 1 + m.length;
  } else if (d.length < 2) {
    cursorIdx = y.length + 1 + m.length + 1 + d.length;
  }

  // 按 cursorIdx 精准切分为光标前/后两段，保留各自的错误标红属性
  const before: FormattedDateSegment[] = [];
  const after: FormattedDateSegment[] = [];
  let pos = 0;
  for (const seg of rawSegments) {
    const segEnd = pos + seg.text.length;
    if (segEnd <= cursorIdx) {
      before.push(seg);
    } else if (pos >= cursorIdx) {
      after.push(seg);
    } else {
      const cut = cursorIdx - pos;
      before.push({ text: seg.text.slice(0, cut), invalid: seg.invalid });
      after.push({ text: seg.text.slice(cut), invalid: seg.invalid });
    }
    pos = segEnd;
  }

  return { before, after, hasContent: true };
}

export const BirthDatePickerModal: React.FC<BirthDatePickerModalProps> = ({
  isOpen,
  value,
  todayStr,
  onConfirm,
  onClose,
}) => {
  // 滚轮与数字键盘共同遵循所选国家实时日期推算的 [minDateStr, maxDateStr] 动态合法区间（严格 ≤ 120 岁）
  const bounds = useMemo(() => getBirthDateBounds(todayStr, MAX_SELECTABLE_AGE), [todayStr]);
  const minSlash = useMemo(() => bounds.minDateStr.replace(/-/g, '/'), [bounds.minDateStr]);
  const maxSlash = useMemo(() => bounds.maxDateStr.replace(/-/g, '/'), [bounds.maxDateStr]);

  const savedParts = useMemo(() => parseIsoDate(value), [value]);
  const savedIso = savedParts ? toIsoDate(savedParts.y, savedParts.m, savedParts.d) : null;
  const savedOutOfBounds =
    savedIso !== null && (savedIso < bounds.minDateStr || savedIso > bounds.maxDateStr);

  const [selY, setSelY] = useState<number | null>(
    savedParts && !savedOutOfBounds ? savedParts.y : null
  );
  const [selM, setSelM] = useState<number | null>(
    savedParts && !savedOutOfBounds ? savedParts.m : null
  );
  const [selD, setSelD] = useState<number | null>(
    savedParts && !savedOutOfBounds ? savedParts.d : null
  );
  const [clearedOutOfBounds, setClearedOutOfBounds] = useState(false);

  // 数字键盘 xxxx/xx/xx 三段槽位
  const [yearStr, setYearStr] = useState<string>(
    savedParts && !savedOutOfBounds ? String(savedParts.y) : ''
  );
  const [monthStr, setMonthStr] = useState<string>(
    savedParts && !savedOutOfBounds ? pad2(savedParts.m) : ''
  );
  const [dayStr, setDayStr] = useState<string>(
    savedParts && !savedOutOfBounds ? pad2(savedParts.d) : ''
  );
  const [quickErr, setQuickErr] = useState<string | null>(null);
  const [inputMode, setInputMode] = useState<'wheel' | 'keypad'>('wheel');
  const [wheelSyncNonce, setWheelSyncNonce] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    if (savedParts && !savedOutOfBounds) {
      setSelY(savedParts.y);
      setSelM(savedParts.m);
      setSelD(savedParts.d);
      setYearStr(String(savedParts.y));
      setMonthStr(pad2(savedParts.m));
      setDayStr(pad2(savedParts.d));
    } else {
      setSelY(null);
      setSelM(null);
      setSelD(null);
      setYearStr('');
      setMonthStr('');
      setDayStr('');
    }
    setClearedOutOfBounds(false);
    setQuickErr(null);
    setInputMode('wheel');
    setWheelSyncNonce((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, value, bounds.maxY, bounds.maxM, bounds.maxD]);

  // 动态年份列表：严格随所选国家当天日期在 [bounds.minY, bounds.maxY] 之间自动切换
  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = bounds.maxY; y >= bounds.minY; y--) arr.push(y);
    return arr;
  }, [bounds.maxY, bounds.minY]);

  const minMonthForYear = selY === bounds.minY ? bounds.minM : 1;
  const maxMonthForYear = selY === bounds.maxY ? bounds.maxM : 12;

  const minDayForMonth = selY === bounds.minY && selM === bounds.minM ? bounds.minD : 1;
  const maxDayForMonth = useMemo(() => {
    if (selM === null) return 31;
    const refYear = selY ?? bounds.maxY;
    const total = new Date(refYear, selM, 0).getDate();
    if (selY === bounds.maxY && selM === bounds.maxM) return Math.min(total, bounds.maxD);
    return total;
  }, [selY, selM, bounds.maxY, bounds.maxM, bounds.maxD]);

  const wheelMonths = useMemo(() => {
    const arr: number[] = [];
    for (let m = minMonthForYear; m <= maxMonthForYear; m++) arr.push(m);
    return arr;
  }, [minMonthForYear, maxMonthForYear]);

  const wheelDays = useMemo(() => {
    const arr: number[] = [];
    for (let d = minDayForMonth; d <= maxDayForMonth; d++) arr.push(d);
    return arr;
  }, [minDayForMonth, maxDayForMonth]);

  // 若弹窗开启期间现实日期跨零点导致当前滚轮选中日期滑出新边界，自动收敛到最新合法区间
  useEffect(() => {
    if (!isOpen || inputMode !== 'wheel') return;
    if (selY === null) return;
    if (selY < bounds.minY || selY > bounds.maxY) {
      const clampedY = Math.min(bounds.maxY, Math.max(bounds.minY, selY));
      const nMinM = clampedY === bounds.minY ? bounds.minM : 1;
      const nMaxM = clampedY === bounds.maxY ? bounds.maxM : 12;
      const clampedM = selM !== null ? Math.min(nMaxM, Math.max(nMinM, selM)) : null;
      let clampedD = selD;
      if (clampedM !== null && clampedD !== null) {
        const md = new Date(clampedY, clampedM, 0).getDate();
        const nMinD = clampedY === bounds.minY && clampedM === bounds.minM ? bounds.minD : 1;
        const nMaxD =
          clampedY === bounds.maxY && clampedM === bounds.maxM ? Math.min(md, bounds.maxD) : md;
        clampedD = Math.min(nMaxD, Math.max(nMinD, clampedD));
      }
      setSelY(clampedY);
      setSelM(clampedM);
      setSelD(clampedD);
      setYearStr(String(clampedY));
      setMonthStr(clampedM !== null ? pad2(clampedM) : '');
      setDayStr(clampedD !== null ? pad2(clampedD) : '');
    } else if (selM !== null && (selM < minMonthForYear || selM > maxMonthForYear)) {
      const clampedM = Math.min(maxMonthForYear, Math.max(minMonthForYear, selM));
      let clampedD = selD;
      if (clampedD !== null) {
        const md = new Date(selY, clampedM, 0).getDate();
        const nMinD = selY === bounds.minY && clampedM === bounds.minM ? bounds.minD : 1;
        const nMaxD =
          selY === bounds.maxY && clampedM === bounds.maxM ? Math.min(md, bounds.maxD) : md;
        clampedD = Math.min(nMaxD, Math.max(nMinD, clampedD));
      }
      setSelM(clampedM);
      setSelD(clampedD);
      setMonthStr(pad2(clampedM));
      setDayStr(clampedD !== null ? pad2(clampedD) : '');
    } else if (selD !== null && (selD < minDayForMonth || selD > maxDayForMonth)) {
      const clampedD = Math.min(maxDayForMonth, Math.max(minDayForMonth, selD));
      setSelD(clampedD);
      setDayStr(pad2(clampedD));
    }
  }, [
    isOpen,
    inputMode,
    bounds.minY,
    bounds.maxY,
    bounds.minM,
    bounds.maxM,
    bounds.minD,
    bounds.maxD,
    selY,
    selM,
    selD,
    minMonthForYear,
    maxMonthForYear,
    minDayForMonth,
    maxDayForMonth,
  ]);

  if (!isOpen) return null;

  const hasSavedValue = savedParts !== null;
  const allThreeSelected = selY !== null && selM !== null && selD !== null;
  const allCleared = selY === null && selM === null && selD === null;

  const hasPartialKeypadSlots =
    inputMode === 'keypad' &&
    ((yearStr.length > 0 && yearStr.length < 4) ||
      monthStr.length === 1 ||
      dayStr.length === 1);

  const hasAnyKeypadDigits = yearStr.length > 0 || monthStr.length > 0 || dayStr.length > 0;

  // 若当前已完整选中的年月日与原本已保存的合法出生日期一致，则自动恢复显示“已选：xxxx年xx月xx日”
  const matchesSaved =
    savedParts !== null &&
    !savedOutOfBounds &&
    selY === savedParts.y &&
    selM === savedParts.m &&
    selD === savedParts.d &&
    !hasPartialKeypadSlots &&
    !quickErr;

  const selectedIso = allThreeSelected ? toIsoDate(selY, selM, selD) : null;
  const selectedInBounds =
    selectedIso !== null &&
    selectedIso >= bounds.minDateStr &&
    selectedIso <= bounds.maxDateStr;

  const canClearSaved =
    hasSavedValue &&
    allCleared &&
    (!savedOutOfBounds || clearedOutOfBounds) &&
    (inputMode === 'wheel' || !hasAnyKeypadDigits);

  // 仅当：（1）年月日均已合法选中且落在所选国家当天 ≤ 120 岁范围内；或（2）已显式清空原出生日期待确认，才允许点击“确定”
  const canConfirm = !quickErr && !hasPartialKeypadSlots && (selectedInBounds || canClearSaved);

  const statusText = (() => {
    if (allCleared) {
      if (savedOutOfBounds && !clearedOutOfBounds && savedParts) {
        return `已存：${savedParts.y}年${pad2(savedParts.m)}月${pad2(savedParts.d)}日（超${MAX_SELECTABLE_AGE}岁）`;
      }
      return '未选';
    }
    const parts =
      `${selY !== null ? `${selY}年` : ''}` +
      `${selM !== null ? `${pad2(selM)}月` : ''}` +
      `${selD !== null ? `${pad2(selD)}日` : ''}`;
    if (matchesSaved) {
      return `已选：${parts}`;
    }
    return `预选：${parts}`;
  })();

  const syncKeypadSlots = (nextYStr: string, nextMStr: string, nextDStr: string) => {
    setYearStr(nextYStr);
    setMonthStr(nextMStr);
    setDayStr(nextDStr);

    let err: string | null = null;
    let nextSelY: number | null = null;
    let nextSelM: number | null = null;
    let nextSelD: number | null = null;

    if (nextYStr.length === 4) {
      const y = parseInt(nextYStr, 10);
      if (y < bounds.minY || y > bounds.maxY) {
        err = `年份范围应为 ${bounds.minY}-${bounds.maxY}`;
      } else {
        nextSelY = y;
      }
    }

    if (nextMStr.length === 2) {
      const m = parseInt(nextMStr, 10);
      if (m < 1 || m > 12) {
        err = err ?? '月份范围应为 01-12';
      } else if (nextSelY === bounds.minY && m < bounds.minM) {
        err = err ?? `最早可选 ${minSlash}`;
      } else if (nextSelY === bounds.maxY && m > bounds.maxM) {
        err = err ?? '出生日期不能晚于今天';
      } else {
        nextSelM = m;
      }
    }

    if (nextDStr.length === 2) {
      const d = parseInt(nextDStr, 10);
      const refYear = nextSelY ?? bounds.maxY;
      const monthDays = nextSelM !== null ? new Date(refYear, nextSelM, 0).getDate() : 31;
      const minD = nextSelY === bounds.minY && nextSelM === bounds.minM ? bounds.minD : 1;
      const maxD =
        nextSelY === bounds.maxY && nextSelM === bounds.maxM
          ? Math.min(monthDays, bounds.maxD)
          : monthDays;
      if (d < 1 || d > monthDays) {
        err =
          err ??
          (nextSelM !== null
            ? `${nextSelM}月日期范围应为 01-${pad2(monthDays)}`
            : '日期范围应为 01-31');
      } else if (d < minD) {
        err = err ?? `最早可选 ${minSlash}`;
      } else if (d > maxD) {
        err = err ?? '出生日期不能晚于今天';
      } else {
        nextSelD = d;
      }
    }

    if (!err && nextSelY !== null && nextSelM !== null && nextSelD !== null) {
      const iso = toIsoDate(nextSelY, nextSelM, nextSelD);
      if (iso < bounds.minDateStr) {
        nextSelD = null;
        err = `最早可选 ${minSlash}`;
      } else if (iso > bounds.maxDateStr) {
        nextSelD = null;
        err = '出生日期不能晚于今天';
      }
    }

    setSelY(nextSelY);
    setSelM(nextSelM);
    setSelD(nextSelD);
    setQuickErr(err);
  };

  const handleClearDraft = () => {
    // 清空不直接保存或退出，置为未选状态，等待用户点击“确定”才完成清空
    setSelY(null);
    setSelM(null);
    setSelD(null);
    setYearStr('');
    setMonthStr('');
    setDayStr('');
    setClearedOutOfBounds(true);
    setQuickErr(null);
  };

  const yearInvalid = yearStr.length === 4 && selY === null;
  const monthInvalid = monthStr.length === 2 && selM === null;
  const dayInvalid = dayStr.length === 2 && selD === null;

  const handleKeypadTap = (k: string) => {
    if (k === 'clear') {
      handleClearDraft();
      return;
    }
    if (k === 'back') {
      // 1. 若某段处于正在修正/未输满状态，优先继续清除该段（避免如 0000/02/02 删完一位变 000/02/02 后误删末尾有效日期）
      if (yearStr.length > 0 && yearStr.length < 4) {
        syncKeypadSlots(yearStr.slice(0, -1), monthStr, dayStr);
      } else if (monthStr.length === 1) {
        syncKeypadSlots(yearStr, '', dayStr);
      } else if (dayStr.length === 1) {
        syncKeypadSlots(yearStr, monthStr, '');
      } else if (yearInvalid) {
        // 2. 年月日存在错误段时，优先清除错误的地方（年 -> 月 -> 日）
        syncKeypadSlots(yearStr.slice(0, -1), monthStr, dayStr);
      } else if (monthInvalid) {
        syncKeypadSlots(yearStr, monthStr.slice(0, -1), dayStr);
      } else if (dayInvalid) {
        syncKeypadSlots(yearStr, monthStr, dayStr.slice(0, -1));
      } else if (dayStr.length > 0) {
        // 3. 年月日均无错误时，从最后一位（日 -> 月 -> 年）开始清除
        syncKeypadSlots(yearStr, monthStr, dayStr.slice(0, -1));
      } else if (monthStr.length > 0) {
        syncKeypadSlots(yearStr, monthStr.slice(0, -1), '');
      } else if (yearStr.length > 0) {
        syncKeypadSlots(yearStr.slice(0, -1), '', '');
      }
      return;
    }

    // 输入数字时始终按 年 -> 月 -> 日 顺序自动回填对应槽位
    if (yearStr.length < 4) {
      syncKeypadSlots(yearStr + k, monthStr, dayStr);
    } else if (monthStr.length < 2) {
      syncKeypadSlots(yearStr, monthStr + k, dayStr);
    } else if (dayStr.length < 2) {
      syncKeypadSlots(yearStr, monthStr, dayStr + k);
    }
  };

  const handleSwitchMode = () => {
    if (inputMode === 'wheel') {
      setYearStr(selY !== null ? String(selY) : '');
      setMonthStr(selM !== null ? pad2(selM) : '');
      setDayStr(selD !== null ? pad2(selD) : '');
      setQuickErr(null);
      setInputMode('keypad');
    } else {
      // 切回滚轮时仅保留合法已填槽位，清掉未输完的残缺半截字符
      setYearStr(selY !== null ? String(selY) : '');
      setMonthStr(selM !== null ? pad2(selM) : '');
      setDayStr(selD !== null ? pad2(selD) : '');
      setQuickErr(null);
      setInputMode('wheel');
      setWheelSyncNonce((n) => n + 1);
    }
  };

  const handleCommit = () => {
    if (!canConfirm) return;
    if (canClearSaved) {
      onConfirm(undefined);
      onClose();
      return;
    }
    if (selY !== null && selM !== null && selD !== null) {
      const iso = toIsoDate(selY, selM, selD);
      if (iso < bounds.minDateStr) {
        setQuickErr(`最早可选 ${minSlash}`);
        return;
      }
      if (iso > bounds.maxDateStr) {
        setQuickErr('出生日期不能晚于今天');
        return;
      }
      onConfirm(iso);
      onClose();
    }
  };

  const totalDigits = yearStr.length + monthStr.length + dayStr.length;
  const formattedDisplay = buildFormattedDateSegments(yearStr, monthStr, dayStr, {
    y: yearInvalid,
    m: monthInvalid,
    d: dayInvalid,
  });

  return (
    <GestureSheet
      isOpen={isOpen}
      onClose={onClose}
      usePortal
      pullToDismiss="none"
      closeOnBackdrop
      backLayerKey="birth-date-modal"
      sheetClassName="w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3.5 t-modal-glass"
    >
      {/* 顶栏：标题 + 模式切换 + 滚轮模式专属清空按钮 */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold flex items-center gap-1.5 shrink-0">
          <Calendar className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
          选择出生日期
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSwitchMode}
            className="text-[11px] font-bold px-2.5 py-1 rounded-full t-pill-soft inline-flex items-center gap-1 active:scale-95 transition"
          >
            {inputMode === 'keypad' ? (
              <>
                <WheelDialIcon className="w-3.5 h-3.5" />
                滚轮
              </>
            ) : (
              <>
                <Keyboard className="w-3.5 h-3.5" />
                键盘
              </>
            )}
          </button>

          {inputMode === 'wheel' &&
            (!allCleared || (savedOutOfBounds && !clearedOutOfBounds)) && (
              <button
                type="button"
                onClick={handleClearDraft}
                className="text-xs font-semibold px-2.5 py-1 rounded-full t-card-muted active:scale-95 transition"
                style={{ color: 'var(--t-danger)' }}
              >
                清空
              </button>
            )}
        </div>
      </div>

        {/* 若已存出生日期随真实时间已自然跨过 120 岁（如跨 121 岁生日），提示当前动态合法范围，支持保留、清空或重选 */}
        {savedOutOfBounds && allCleared && !clearedOutOfBounds && savedParts && (
          <div
            className="text-[11px] font-medium px-3 py-2 rounded-2xl t-card-muted leading-relaxed tabular-nums"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            已存日期 {savedParts.y}/{pad2(savedParts.m)}/{pad2(savedParts.d)} 超出可选范围（{minSlash}–{maxSlash}）
          </div>
        )}

        {/* 仅在键盘模式显示 xxxx/xx/xx 自动斜杠输入栏 */}
        {inputMode === 'keypad' && (
          <div className="space-y-1">
            <div
              className="w-full t-input rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold tabular-nums"
              style={{ borderColor: 'var(--t-accent)' }}
            >
              <span className="flex items-center min-w-0 font-bold tracking-wider">
                {formattedDisplay.hasContent ? (
                  <>
                    {formattedDisplay.before.map((seg, i) => (
                      <span
                        key={`b-${i}`}
                        style={seg.invalid ? { color: 'var(--t-danger)' } : undefined}
                      >
                        {seg.text}
                      </span>
                    ))}
                    <span
                      className="inline-block w-0.5 h-3.5 mx-[1px] rounded-full animate-pulse shrink-0"
                      style={{ backgroundColor: 'var(--t-accent)' }}
                    />
                    {formattedDisplay.after.map((seg, i) => (
                      <span
                        key={`a-${i}`}
                        style={seg.invalid ? { color: 'var(--t-danger)' } : undefined}
                      >
                        {seg.text}
                      </span>
                    ))}
                  </>
                ) : (
                  <>
                    <span className="opacity-45 font-normal tracking-normal">如 1989/06/04</span>
                    <span
                      className="inline-block w-0.5 h-3.5 ml-1 rounded-full animate-pulse shrink-0"
                      style={{ backgroundColor: 'var(--t-accent)' }}
                    />
                  </>
                )}
              </span>
              <span className="text-[10px] opacity-55 shrink-0">{totalDigits}/8 位</span>
            </div>
            {quickErr && (
              <div className="text-[11px] font-semibold px-1" style={{ color: 'var(--t-danger)' }}>
                {quickErr}
              </div>
            )}
          </div>
        )}

        {inputMode === 'keypad' ? (
          /* 液态玻璃 xxxx/xx/xx 数字键盘 */
          <div
            data-no-sheet-drag="true"
            className="grid grid-cols-3 gap-2 tabular-nums select-none"
          >
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleKeypadTap(digit)}
                className="py-3 rounded-2xl t-card-muted text-lg font-extrabold active:scale-95 transition"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleKeypadTap('clear')}
              className="py-3 rounded-2xl t-card-muted text-xs font-bold opacity-75 active:scale-95 transition"
            >
              清空
            </button>
            <button
              type="button"
              onClick={() => handleKeypadTap('0')}
              className="py-3 rounded-2xl t-card-muted text-lg font-extrabold active:scale-95 transition"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => handleKeypadTap('back')}
              className="py-3 rounded-2xl t-card-muted flex items-center justify-center active:scale-95 transition"
              aria-label="退格"
            >
              <Delete className="w-5 h-5 opacity-75" />
            </button>
          </div>
        ) : (
          /* 三列无限循环滚轮式 年 / 月 / 日 选择器（仅保留纯数字，无单位后缀） */
          <div data-no-sheet-drag="true" className="grid grid-cols-3 gap-2 tabular-nums">
            <InfiniteBirthWheelColumn
              label="年"
              items={years}
              value={selY}
              fallbackValue={bounds.maxY}
              syncNonce={wheelSyncNonce}
              onChange={(y) => {
                setSelY(y);
                const nextMinM = y === bounds.minY ? bounds.minM : 1;
                const nextMaxM = y === bounds.maxY ? bounds.maxM : 12;
                const clampedM =
                  selM !== null ? Math.min(nextMaxM, Math.max(nextMinM, selM)) : null;
                let clampedD = selD;
                if (clampedM !== null && clampedD !== null) {
                  const monthDays = new Date(y, clampedM, 0).getDate();
                  const nextMinD =
                    y === bounds.minY && clampedM === bounds.minM ? bounds.minD : 1;
                  const nextMaxD =
                    y === bounds.maxY && clampedM === bounds.maxM
                      ? Math.min(monthDays, bounds.maxD)
                      : monthDays;
                  clampedD = Math.min(nextMaxD, Math.max(nextMinD, clampedD));
                }
                setSelM(clampedM);
                setSelD(clampedD);
                setYearStr(String(y));
                setMonthStr(clampedM !== null ? pad2(clampedM) : '');
                setDayStr(clampedD !== null ? pad2(clampedD) : '');
                setQuickErr(null);
              }}
            />

            <InfiniteBirthWheelColumn
              label="月"
              items={wheelMonths}
              value={selM}
              fallbackValue={bounds.maxM}
              syncNonce={wheelSyncNonce}
              onChange={(m) => {
                setSelM(m);
                let clampedD = selD;
                if (clampedD !== null) {
                  const refYear = selY ?? bounds.maxY;
                  const monthDays = new Date(refYear, m, 0).getDate();
                  const nextMinD =
                    selY === bounds.minY && m === bounds.minM ? bounds.minD : 1;
                  const nextMaxD =
                    selY === bounds.maxY && m === bounds.maxM
                      ? Math.min(monthDays, bounds.maxD)
                      : monthDays;
                  clampedD = Math.min(nextMaxD, Math.max(nextMinD, clampedD));
                }
                setSelD(clampedD);
                setMonthStr(pad2(m));
                setDayStr(clampedD !== null ? pad2(clampedD) : '');
                setQuickErr(null);
              }}
            />

            <InfiniteBirthWheelColumn
              label="日"
              items={wheelDays}
              value={selD}
              fallbackValue={bounds.maxD}
              syncNonce={wheelSyncNonce}
              onChange={(d) => {
                setSelD(d);
                setDayStr(pad2(d));
                setQuickErr(null);
              }}
            />
          </div>
        )}

        {/* 底部状态与确认按钮 */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="text-xs font-bold tabular-nums" style={{ color: 'var(--t-text-secondary)' }}>
            {statusText}
          </div>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleCommit}
            className={`px-5 py-2.5 rounded-2xl t-btn-accent text-xs font-bold inline-flex items-center justify-center transition ${
              canConfirm ? 'active:scale-95' : 'opacity-40 cursor-not-allowed'
            }`}
          >
            确定
          </button>
        </div>
    </GestureSheet>
  );
};
