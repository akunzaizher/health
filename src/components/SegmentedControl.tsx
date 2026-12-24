import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
}

interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** 轨道底面材质：'input' (t-input) | 'muted' (t-card-muted) | 'nav' (t-nav) */
  surface?: 'input' | 'muted' | 'nav';
  /** true 时使用等宽 grid 铺满容器；false 时自适应内容宽度 inline-flex */
  fullWidth?: boolean;
  /** 外框圆角类 */
  radiusClass?: string;
  /** 滑动指示块圆角类 */
  thumbRadiusClass?: string;
  /** 容器自定义样式（如 p-0.5 / gap-1 / text-xs） */
  className?: string;
  /** 选项按钮自定义样式（如 py-1.5 / px-2.5） */
  itemClassName?: string;
  /** 未选中项样式 */
  inactiveClassName?: string;
  /** 容器内联样式 */
  style?: React.CSSProperties;
  ariaLabel?: string;
}

interface ThumbRect {
  left: number;
  top: number;
  width: number;
  height: number;
  ready: boolean;
  animated: boolean;
}

const SURFACE_CLASS: Record<NonNullable<SegmentedControlProps<string>['surface']>, string> = {
  input: 't-input',
  muted: 't-card-muted',
  nav: 't-nav',
};

const RADIUS_CSS_MAP: Record<string, string> = {
  'rounded-full': '9999px',
  'rounded-2xl': '1rem',
  'rounded-xl': '0.75rem',
  'rounded-lg': '0.5rem',
};

/**
 * 统一液态玻璃分段切换控件：点击切换时高亮指示块沿轨道左右流畅滑动（GPU translate3d 合成）。
 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  surface = 'input',
  fullWidth = true,
  radiusClass = 'rounded-xl',
  thumbRadiusClass = 'rounded-lg',
  className = 'p-0.5 gap-1',
  itemClassName = 'py-1.5 text-xs font-bold',
  inactiveClassName = 'opacity-60 hover:opacity-100',
  style,
  ariaLabel,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMeasuredRef = useRef(false);
  const prevValueRef = useRef<T>(value);

  const activeIndex = options.findIndex((opt) => opt.value === value);

  const [thumb, setThumb] = useState<ThumbRect>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
    animated: false,
  });

  const measure = useCallback(
    (allowAnimate: boolean) => {
      if (activeIndex < 0) {
        setThumb((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      const container = containerRef.current;
      const btn = itemRefs.current[activeIndex];
      if (!container || !btn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      let nextLeft = bRect.left - cRect.left - container.clientLeft;
      let nextTop = bRect.top - cRect.top - container.clientTop;
      let nextWidth = bRect.width;
      let nextHeight = bRect.height;
      if (nextWidth <= 0 || nextHeight <= 0) return;

      // 消除高分屏等分网格的亚像素缝隙，首尾选项紧贴轨道左右边界
      if (activeIndex === 0 && Math.abs(nextLeft) <= 1) {
        nextWidth += nextLeft;
        nextLeft = 0;
      }
      if (
        activeIndex === options.length - 1 &&
        Math.abs(nextLeft + nextWidth - container.clientWidth) <= 1.2
      ) {
        nextWidth = container.clientWidth - nextLeft;
      }
      if (Math.abs(nextTop) <= 1) {
        nextTop = 0;
      }
      if (Math.abs(nextTop + nextHeight - container.clientHeight) <= 1.2) {
        nextHeight = container.clientHeight - nextTop;
      }

      const shouldAnimate = allowAnimate && hasMeasuredRef.current;
      hasMeasuredRef.current = true;
      setThumb((prev) => {
        if (
          prev.ready &&
          Math.abs(prev.left - nextLeft) < 0.1 &&
          Math.abs(prev.top - nextTop) < 0.1 &&
          Math.abs(prev.width - nextWidth) < 0.1 &&
          Math.abs(prev.height - nextHeight) < 0.1
        ) {
          return prev;
        }
        return {
          left: nextLeft,
          top: nextTop,
          width: nextWidth,
          height: nextHeight,
          ready: true,
          animated: shouldAnimate,
        };
      });
    },
    [activeIndex, options.length]
  );

  useLayoutEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    prevValueRef.current = value;
    measure(valueChanged);
  }, [value, options.length, measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const remeasureQuietly = () => measure(false);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(remeasureQuietly);
      ro.observe(container);
    }
    window.addEventListener('resize', remeasureQuietly);

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) remeasureQuietly();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
      window.removeEventListener('resize', remeasureQuietly);
    };
  }, [measure]);

  const resolvedContainerRadius = RADIUS_CSS_MAP[radiusClass];
  const resolvedThumbRadius = RADIUS_CSS_MAP[thumbRadiusClass];

  const containerStyle: React.CSSProperties = {
    ...(resolvedContainerRadius ? { borderRadius: resolvedContainerRadius } : {}),
    ...(fullWidth
      ? { gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }
      : {}),
    ...style,
  };

  return (
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={ariaLabel}
      style={containerStyle}
      className={`relative ${fullWidth ? 'grid' : 'inline-flex items-center'} ${radiusClass} ${SURFACE_CLASS[surface]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 left-0 z-0 t-seg-thumb ${thumbRadiusClass}`}
        style={{
          ...(resolvedThumbRadius ? { borderRadius: resolvedThumbRadius } : {}),
          transform: `translate3d(${thumb.left}px, ${thumb.top}px, 0)`,
          width: `${thumb.width}px`,
          height: `${thumb.height}px`,
          opacity: thumb.ready ? 1 : 0,
          transition: thumb.animated
            ? fullWidth
              ? 'transform 250ms cubic-bezier(0.32, 0.72, 0, 1)'
              : 'transform 250ms cubic-bezier(0.32, 0.72, 0, 1), width 250ms cubic-bezier(0.32, 0.72, 0, 1)'
            : 'none',
          willChange: thumb.animated ? 'transform' : 'auto',
        }}
      />
      {options.map((opt, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={opt.ariaLabel}
            onClick={() => {
              if (!isActive) onChange(opt.value);
            }}
            className={`relative z-10 flex items-center justify-center whitespace-nowrap select-none transition-colors duration-150 ${thumbRadiusClass} ${itemClassName} ${
              isActive ? '' : inactiveClassName
            }`}
            style={isActive ? { color: 'var(--t-accent-fg)' } : undefined}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
