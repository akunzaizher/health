import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Clock, X } from 'lucide-react';

interface TimePickerModalProps {
  isOpen: boolean;
  /** 点开瞬间定格的时间 HH:mm（打开期间保持固定不随系统跳变） */
  initialTime: string;
  /** 自定义标题（默认：选择食用时间） */
  title?: string;
  onConfirm: (timeStr: string) => void;
  onCancel: () => void;
}

const ITEM_H = 36;
const VISIBLE_ROWS = 5;
const VIEWPORT_H = ITEM_H * VISIBLE_ROWS; // 180px
const PAD_Y = ITEM_H * 2; // 72px，使第 i 项精准居中于 scrollTop = i * ITEM_H
const CYCLES = 5;
const MID_CYCLE = 2;

const pad2 = (n: number) => String(n).padStart(2, '0');

interface InfiniteWheelColumnProps {
  count: number;
  value: number;
  openNonce: number;
  onChange: (nextVal: number) => void;
}

/**
 * 无限循环时间滚轮列（支持无限向上/向下丝滑循环滚动 + 中央自动吸附 + 点击直达）：
 * - 平铺 5 组完整循环列表（时 24×5=120 项，分 60×5=300 项），默认定位在中间组；
 * - 滚动接近首尾组边界时无感平移回中间组（保留亚像素偏移），实现真正无限循环；
 * - 停止滚动后自动平滑吸附对齐到正中选中条。
 */
const InfiniteWheelColumn: React.FC<InfiniteWheelColumnProps> = ({
  count,
  value,
  openNonce,
  onChange,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const isJumpingRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  const totalItems = count * CYCLES;

  // 弹窗打开瞬间直接同步居中到中间组的初始值（零闪烁）
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    isJumpingRef.current = true;
    el.scrollTop = (MID_CYCLE * count + value) * ITEM_H;
    requestAnimationFrame(() => {
      isJumpingRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNonce, count]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || isJumpingRef.current) return;

    const rawFloat = el.scrollTop / ITEM_H;
    let rawIdx = Math.round(rawFloat);
    const fracPx = el.scrollTop - rawIdx * ITEM_H;

    // 接近顶部第 0 组或底部第 4 组时，瞬时无感重定位至中间组，保证无限上下滚动不撞墙
    if (rawIdx < count || rawIdx >= (CYCLES - 1) * count) {
      const mod = ((rawIdx % count) + count) % count;
      const targetIdx = MID_CYCLE * count + mod;
      isJumpingRef.current = true;
      el.scrollTop = targetIdx * ITEM_H + fracPx;
      rawIdx = targetIdx;
      requestAnimationFrame(() => {
        isJumpingRef.current = false;
      });
    }

    const nextVal = ((rawIdx % count) + count) % count;
    if (nextVal !== valueRef.current) {
      onChange(nextVal);
    }

    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      const node = scrollerRef.current;
      if (!node) return;
      const idx = Math.round(node.scrollTop / ITEM_H);
      const targetTop = idx * ITEM_H;
      if (Math.abs(node.scrollTop - targetTop) > 0.8) {
        node.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    }, 110);
  };

  const handleItemClick = (flatIdx: number, val: number) => {
    const el = scrollerRef.current;
    if (!el) {
      onChange(val);
      return;
    }
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    const targetTop = flatIdx * ITEM_H;
    if (Math.abs(el.scrollTop - targetTop) < 1) {
      onChange(val);
      return;
    }
    el.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  return (
    <div className="relative" style={{ height: `${VIEWPORT_H}px` }}>
      {/* 中央液态玻璃高亮指示条 */}
      <div
        className="pointer-events-none absolute inset-x-1.5 rounded-xl t-btn-accent"
        style={{ top: `${PAD_Y}px`, height: `${ITEM_H}px` }}
      />

      {/* 无限循环滚动层 */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="relative z-10 h-full overflow-y-auto no-scrollbar px-1.5"
        style={{
          WebkitOverflowScrolling: 'touch',
          overscrollBehavior: 'contain',
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, #000 38%, #000 62%, rgba(0,0,0,0.45) 82%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, #000 38%, #000 62%, rgba(0,0,0,0.45) 82%, transparent 100%)',
        }}
      >
        <div style={{ height: `${PAD_Y}px` }} />
        {Array.from({ length: totalItems }, (_, flatIdx) => {
          const val = flatIdx % count;
          const active = val === value;
          return (
            <button
              key={flatIdx}
              type="button"
              onClick={() => handleItemClick(flatIdx, val)}
              style={{
                height: `${ITEM_H}px`,
                color: active ? 'var(--t-accent-fg)' : 'var(--t-text-primary)',
              }}
              className={`w-full rounded-xl text-xs font-bold flex items-center justify-center transition-opacity ${
                active ? 'opacity-100' : 'opacity-60 hover:opacity-95'
              }`}
            >
              {pad2(val)}
            </button>
          );
        })}
        <div style={{ height: `${PAD_Y}px` }} />
      </div>
    </div>
  );
};

export const TimePickerModal: React.FC<TimePickerModalProps> = ({
  isOpen,
  initialTime,
  title = '选择食用时间',
  onConfirm,
  onCancel,
}) => {
  const [h, setH] = useState(12);
  const [m, setM] = useState(0);
  const [openNonce, setOpenNonce] = useState(0);
  const wasOpenRef = useRef(false);

  // 仅在弹窗由关闭 -> 打开的瞬间读取 initialTime，打开期间完全定格不随外部时钟变动
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const [hh, mm] = initialTime.split(':').map(Number);
      setH(Number.isFinite(hh) ? Math.min(23, Math.max(0, hh)) : 12);
      setM(Number.isFinite(mm) ? Math.min(59, Math.max(0, mm)) : 0);
      setOpenNonce((n) => n + 1);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialTime]);

  if (!isOpen) return null;

  const portalTarget =
    typeof document !== 'undefined'
      ? document.getElementById('app-modal-root') ?? document.body
      : null;

  const modalNode = (
    <div className="fixed inset-0 z-[60] t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl p-4 space-y-3.5 t-modal-glass">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Clock className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
            {title}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-black tabular-nums t-pill-soft px-3 py-0.5 rounded-full">
              {pad2(h)}:{pad2(m)}
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="p-1.5 rounded-full t-card-muted"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 时 / 分双列无限循环液态玻璃滚轮 */}
        <div className="grid grid-cols-2 gap-2.5 tabular-nums">
          <div className="t-card-muted rounded-2xl overflow-hidden">
            <div
              className="text-[10px] font-bold text-center py-1.5"
              style={{ borderBottom: '1px solid var(--t-border)', color: 'var(--t-text-secondary)' }}
            >
              时
            </div>
            <InfiniteWheelColumn
              count={24}
              value={h}
              openNonce={openNonce}
              onChange={setH}
            />
          </div>

          <div className="t-card-muted rounded-2xl overflow-hidden">
            <div
              className="text-[10px] font-bold text-center py-1.5"
              style={{ borderBottom: '1px solid var(--t-border)', color: 'var(--t-text-secondary)' }}
            >
              分
            </div>
            <InfiniteWheelColumn
              count={60}
              value={m}
              openNonce={openNonce}
              onChange={setM}
            />
          </div>
        </div>

        {/* 仅保留取消与确定，无清除/设置 */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="py-2.5 rounded-2xl t-card-muted text-xs font-bold active:scale-95 transition"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onConfirm(`${pad2(h)}:${pad2(m)}`)}
            className="py-2.5 rounded-2xl t-btn-accent text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition"
          >
            <Check className="w-3.5 h-3.5" /> 确定
          </button>
        </div>
      </div>
    </div>
  );

  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
};
