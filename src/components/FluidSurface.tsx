import React, { memo, useEffect, useId, useRef } from 'react';
import { fluidMotionEngine } from '../services/fluidMotionEngine';

export type FluidTone =
  | 'accent'
  | 'water'
  | 'protein'
  | 'carbs'
  | 'fat'
  | 'sleep'
  | 'danger';

export type FluidIntensity = 'subtle' | 'medium' | 'vivid';

interface FluidSurfaceProps {
  /** 0..100 的指标完成度，控制液位高度；<= 0 时完全隐藏且不启动海浪动画 */
  percent: number;
  tone?: FluidTone;
  intensity?: FluidIntensity;
  className?: string;
}

const TONE_VAR_MAP: Record<FluidTone, string> = {
  accent: 'var(--t-accent)',
  water: 'var(--t-water)',
  protein: 'var(--t-protein)',
  carbs: 'var(--t-carbs)',
  fat: 'var(--t-fat)',
  sleep: 'var(--t-sleep)',
  danger: 'var(--t-danger)',
};

const INTENSITY_OPACITY_MAP: Record<
  FluidIntensity,
  {
    bodyTop: string;
    bodyMid: string;
    bodyBottom: string;
    backWave: string;
    midWave: string;
    frontWave: string;
    crest: string;
  }
> = {
  subtle: {
    bodyTop: '13%',
    bodyMid: '17%',
    bodyBottom: '23%',
    backWave: '9%',
    midWave: '12%',
    frontWave: '16%',
    crest: '28%',
  },
  medium: {
    bodyTop: '18%',
    bodyMid: '25%',
    bodyBottom: '34%',
    backWave: '12%',
    midWave: '18%',
    frontWave: '24%',
    crest: '40%',
  },
  vivid: {
    bodyTop: '24%',
    bodyMid: '34%',
    bodyBottom: '46%',
    backWave: '16%',
    midWave: '26%',
    frontWave: '35%',
    crest: '54%',
  },
};

// 严格周期 T=400（双周期 800）的非对称多谐波海浪曲线，谷圆峰敛更贴近真实海面
const WAVE_BACK_D =
  'M0 16 C40 6 95 24 150 15 C205 6 260 22 320 14 C355 9 380 12 400 16 ' +
  'C440 6 495 24 550 15 C605 6 660 22 720 14 C755 9 780 12 800 16 L800 32 L0 32 Z';

const WAVE_MID_D =
  'M0 14 C55 24 110 5 170 13 C230 21 290 6 350 14 C372 17 388 16 400 14 ' +
  'C455 24 510 5 570 13 C630 21 690 6 750 14 C772 17 788 16 800 14 L800 32 L0 32 Z';

const WAVE_FRONT_PATH_D =
  'M0 13 C48 4 102 22 158 14 C214 6 270 21 328 12 C358 7 382 10 400 13 ' +
  'C448 4 502 22 558 14 C614 6 670 21 728 12 C758 7 782 10 800 13';

const WAVE_FRONT_FILL_D = `${WAVE_FRONT_PATH_D} L800 30 L0 30 Z`;

const FluidSurfaceInner: React.FC<FluidSurfaceProps> = ({
  percent,
  tone = 'accent',
  intensity = 'medium',
  className = '',
}) => {
  const safePct = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const hasFluid = safePct > 0;
  // 0 或无数据时水位完全沉底隐藏且无动画；有值时按真实比例映射至 8%~100% 并平滑过渡
  const fillPct = hasFluid ? Math.max(8, Math.min(100, safePct)) : 0;
  const colorVar = TONE_VAR_MAP[tone];
  const ops = INTENSITY_OPACITY_MAP[intensity];
  const gradId = useId();

  const tiltLayerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = tiltLayerRef.current;
    if (!el || !hasFluid) return;
    return fluidMotionEngine.registerSurface(el);
  }, [hasFluid]);

  const levelTransform = hasFluid
    ? `translate3d(0, ${(100 - fillPct).toFixed(2)}%, 0)`
    : 'translate3d(0, calc(100% + 26px), 0)';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-0 ${className}`}
      style={{ contain: 'layout style paint' }}
    >
      <div
        className="absolute inset-0"
        style={{
          transform: levelTransform,
          opacity: hasFluid ? 1 : 0,
          transition:
            'transform 720ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease-out',
          willChange: 'transform, opacity',
        }}
      >
        {/* 外扩旋转层：确保手机倾斜与晃动时绝不露出卡片边角 */}
        <div
          ref={tiltLayerRef}
          className="absolute -left-[30%] -right-[30%] top-0 h-[155%]"
          style={{
            transformOrigin: '50% 0%',
            transform:
              'translate3d(var(--vl-fluid-shift, 0px), var(--vl-fluid-heave, 0px), 0) rotate(var(--vl-fluid-tilt, 0deg))',
            willChange: 'transform',
          }}
        >
          {/* 后层远浪 */}
          <div
            className="absolute -top-[19px] left-0 w-[200%] h-[28px]"
            style={{
              transform: 'translate3d(var(--vl-fluid-phase-b, 0%), 0, 0)',
              willChange: 'transform',
            }}
          >
            <svg
              viewBox="0 0 800 32"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{
                transform: 'scaleY(var(--vl-fluid-slosh, 1))',
                transformOrigin: '50% 100%',
              }}
            >
              <path
                d={WAVE_BACK_D}
                fill={`color-mix(in srgb, ${colorVar} ${ops.backWave}, transparent)`}
              />
            </svg>
          </div>

          {/* 中层涌浪 */}
          <div
            className="absolute -top-[16px] left-0 w-[200%] h-[26px]"
            style={{
              transform: 'translate3d(var(--vl-fluid-phase-m, 0%), 0, 0)',
              willChange: 'transform',
            }}
          >
            <svg
              viewBox="0 0 800 32"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{
                transform: 'scaleY(var(--vl-fluid-slosh, 1))',
                transformOrigin: '50% 100%',
              }}
            >
              <path
                d={WAVE_MID_D}
                fill={`color-mix(in srgb, ${colorVar} ${ops.midWave}, transparent)`}
              />
            </svg>
          </div>

          {/* 前层主海浪 + 顶部柔光浪脊高光 */}
          <div
            className="absolute -top-[14px] left-0 w-[200%] h-[24px]"
            style={{
              transform: 'translate3d(var(--vl-fluid-phase-f, 0%), 0, 0)',
              willChange: 'transform',
            }}
          >
            <svg
              viewBox="0 0 800 30"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{
                transform: 'scaleY(var(--vl-fluid-slosh, 1))',
                transformOrigin: '50% 100%',
              }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`color-mix(in srgb, ${colorVar} ${ops.frontWave}, transparent)`}
                  />
                  <stop
                    offset="100%"
                    stopColor={`color-mix(in srgb, ${colorVar} ${ops.bodyTop}, transparent)`}
                  />
                </linearGradient>
              </defs>
              <path d={WAVE_FRONT_FILL_D} fill={`url(#${gradId})`} />
              <path
                d={WAVE_FRONT_PATH_D}
                fill="none"
                stroke={`color-mix(in srgb, ${colorVar} ${ops.crest}, rgba(255,255,255,0.48))`}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* 下方三段纵深液态主体渐变（大幅下延防止倾斜露底） */}
          <div
            className="absolute top-[6px] bottom-0 left-0 right-0"
            style={{
              background: `linear-gradient(180deg, color-mix(in srgb, ${colorVar} ${ops.bodyTop}, transparent) 0%, color-mix(in srgb, ${colorVar} ${ops.bodyMid}, transparent) 42%, color-mix(in srgb, ${colorVar} ${ops.bodyBottom}, transparent) 100%)`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export const FluidSurface = memo(FluidSurfaceInner);
