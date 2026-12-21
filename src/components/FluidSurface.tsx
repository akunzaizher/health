import React, { memo } from 'react';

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
  /** 0..100 的指标完成度，控制液位高度 */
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
  { bodyTop: string; bodyBottom: string; backWave: string; frontWave: string; crest: string }
> = {
  subtle: {
    bodyTop: '14%',
    bodyBottom: '22%',
    backWave: '10%',
    frontWave: '16%',
    crest: '28%',
  },
  medium: {
    bodyTop: '20%',
    bodyBottom: '32%',
    backWave: '14%',
    frontWave: '24%',
    crest: '38%',
  },
  vivid: {
    bodyTop: '28%',
    bodyBottom: '44%',
    backWave: '20%',
    frontWave: '34%',
    crest: '50%',
  },
};

const FluidSurfaceInner: React.FC<FluidSurfaceProps> = ({
  percent,
  tone = 'accent',
  intensity = 'medium',
  className = '',
}) => {
  const safePct = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  // 0% 时保留极低 4% 轻浪底线保持视觉生命感；有值时按真实比例映射至 8%~100%
  const fillPct = safePct <= 0 ? 4 : Math.max(8, Math.min(100, safePct));
  const colorVar = TONE_VAR_MAP[tone];
  const ops = INTENSITY_OPACITY_MAP[intensity];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-0 ${className}`}
    >
      <div
        className="absolute inset-0"
        style={{
          transform: `translate3d(0, ${(100 - fillPct).toFixed(2)}%, 0)`,
          transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
      >
        {/* 响应全局陀螺仪倾角与摇晃冲量的倾斜流体层（左右外扩 24% 确保倾转无露角） */}
        <div
          className="absolute inset-y-0 -left-[24%] -right-[24%] origin-top"
          style={{
            transform:
              'translate3d(var(--vl-fluid-shift, 0px), 0, 0) rotate(var(--vl-fluid-tilt, 0deg))',
            willChange: 'transform',
          }}
        >
          {/* 后层缓流海浪 */}
          <div
            className="absolute -top-[16px] left-0 w-[200%] h-[20px] vl-fluid-wave-back"
            style={{
              transformOrigin: '50% 100%',
            }}
          >
            <svg
              viewBox="0 0 400 24"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{
                transform: 'scaleY(var(--vl-fluid-slosh, 1))',
                transformOrigin: '50% 100%',
              }}
            >
              <path
                d="M0 14 Q50 2 100 14 T200 14 T300 14 T400 14 L400 24 L0 24 Z"
                fill={`color-mix(in srgb, ${colorVar} ${ops.backWave}, transparent)`}
              />
            </svg>
          </div>

          {/* 前层主海浪 + 顶部柔光浪脊 */}
          <div className="absolute -top-[13px] left-0 w-[200%] h-[18px] vl-fluid-wave-front">
            <svg
              viewBox="0 0 400 22"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{
                transform: 'scaleY(var(--vl-fluid-slosh, 1))',
                transformOrigin: '50% 100%',
              }}
            >
              <path
                d="M0 12 Q50 21 100 12 T200 12 T300 12 T400 12 L400 22 L0 22 Z"
                fill={`color-mix(in srgb, ${colorVar} ${ops.frontWave}, transparent)`}
              />
              <path
                d="M0 12 Q50 21 100 12 T200 12 T300 12 T400 12"
                fill="none"
                stroke={`color-mix(in srgb, ${colorVar} ${ops.crest}, rgba(255,255,255,0.45))`}
                strokeWidth="1.25"
              />
            </svg>
          </div>

          {/* 下方液态主体渐变填充（向下外扩以防倾斜露底） */}
          <div
            className="absolute top-[3px] bottom-[-40%] left-0 right-0"
            style={{
              background: `linear-gradient(180deg, color-mix(in srgb, ${colorVar} ${ops.bodyTop}, transparent) 0%, color-mix(in srgb, ${colorVar} ${ops.bodyBottom}, transparent) 100%)`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export const FluidSurface = memo(FluidSurfaceInner);
