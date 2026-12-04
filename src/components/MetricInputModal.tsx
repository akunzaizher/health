import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Delete, Percent, SlidersHorizontal, X } from 'lucide-react';
import { round1 } from '../utils/nutrition';
import { useKeyboardPrefs } from '../services/keyboardPrefs';

export interface MetricFieldConfig {
  key: string;
  label: string;
  unit: string;
  mode: 'keypad' | 'slider';
  value?: number;
  min: number;
  max: number;
  step: number;
  allowDecimal: boolean;
  optional: boolean;
  defaultFallback?: number;
  recommendedValue?: number;
  recommendedRange?: [number, number];
  /** 隐藏数字输入框内的步进微调胶囊（如 -50 / +50） */
  hideStepButtons?: boolean;
  /** 隐藏左下角“已填：xx / 默认：xx”汇总文案 */
  hideFooterSummary?: boolean;
}

interface MetricInputModalProps {
  config: MetricFieldConfig | null;
  onConfirm: (value: number | undefined) => void;
  onClose: () => void;
}

const SLIDER_TICKS = [0, 25, 50, 75, 100];

export const MetricInputModal: React.FC<MetricInputModalProps> = ({
  config,
  onConfirm,
  onClose,
}) => {
  // 键盘模式状态
  const [text, setText] = useState('');
  const [isFresh, setIsFresh] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 滑动条模式状态（0% - 100%，支持 0.1 精度）
  const [sliderVal, setSliderVal] = useState(15);
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const { keyboardScale, keyScale } = useKeyboardPrefs();

  const configKey = config?.key ?? null;

  // 仅在切换打开新字段（configKey 变更）时初始化，防止设置页每秒时钟刷新重置用户输入或滑动值
  useEffect(() => {
    if (!config || !configKey) return;
    setErrorMsg(null);
    if (config.mode === 'slider') {
      const init =
        config.value !== undefined
          ? Math.min(config.max, Math.max(config.min, config.value))
          : config.recommendedValue !== undefined
            ? Math.min(config.max, Math.max(config.min, config.recommendedValue))
            : 15;
      setSliderVal(round1(init));
      setIsDragging(false);
    } else {
      setText(config.value !== undefined ? String(config.value) : '');
      setIsFresh(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configKey]);

  if (!config) return null;

  const isSlider = config.mode === 'slider';

  const updateSliderFromClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = config.min + ratio * (config.max - config.min);
    const snapped = round1(Math.round(raw / config.step) * config.step);
    setSliderVal(Math.min(config.max, Math.max(config.min, snapped)));
  };

  const nudgeSlider = (delta: number) => {
    setSliderVal((prev) => {
      const next = round1(prev + delta);
      return Math.min(config.max, Math.max(config.min, next));
    });
  };

  const handleKeyPress = (k: string) => {
    setErrorMsg(null);

    if (k === 'clear') {
      setText('');
      setIsFresh(false);
      return;
    }

    if (k === 'back') {
      setIsFresh(false);
      setText((prev) => prev.slice(0, -1));
      return;
    }

    if (k === '.') {
      if (!config.allowDecimal) return;
      if (isFresh || text === '') {
        setText('0.');
        setIsFresh(false);
        return;
      }
      if (text.includes('.')) return;
      setText(`${text}.`);
      return;
    }

    // 数字 0-9
    const base = isFresh ? '' : text;
    if (isFresh) setIsFresh(false);

    // 限制小数位最多 1 位、整数位最多 4 位
    if (base.includes('.')) {
      const [, dec] = base.split('.');
      if (dec.length >= 1) return;
      setText(`${base}${k}`);
      return;
    }

    if (base === '0') {
      setText(k);
      return;
    }

    const maxIntDigits = String(Math.max(1, Math.floor(config.max))).length;
    if (base.length >= maxIntDigits) return;
    setText(`${base}${k}`);
  };

  const nudgeKeypad = (delta: number) => {
    setErrorMsg(null);
    setIsFresh(false);
    const current = parseFloat(text);
    const seed = Number.isFinite(current)
      ? current
      : config.recommendedValue ?? config.defaultFallback ?? config.min;
    const nextRaw = config.allowDecimal ? round1(seed + delta) : Math.round(seed + delta);
    const clamped = Math.min(config.max, Math.max(config.min, nextRaw));
    setText(String(clamped));
  };

  const handleConfirm = () => {
    if (isSlider) {
      const clamped = round1(Math.min(config.max, Math.max(config.min, sliderVal)));
      onConfirm(clamped);
      onClose();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      if (config.optional) {
        onConfirm(undefined);
        onClose();
        return;
      }
      onConfirm(config.defaultFallback ?? config.min);
      onClose();
      return;
    }

    const parsed = parseFloat(trimmed);
    if (!Number.isFinite(parsed)) {
      setErrorMsg('请输入有效数值');
      return;
    }

    if (parsed < config.min || parsed > config.max) {
      setErrorMsg(`范围需在 ${config.min} – ${config.max} ${config.unit} 之间`);
      return;
    }

    const finalVal = config.allowDecimal ? round1(parsed) : Math.round(parsed);
    onConfirm(finalVal);
    onClose();
  };

  // 体脂健康区间评估标签
  const sliderZoneMeta = (() => {
    if (!isSlider || !config.recommendedRange) return null;
    const [lo, hi] = config.recommendedRange;
    if (sliderVal < lo) {
      return { text: `偏低 · 参考 ${lo}–${hi}%`, isGood: false };
    }
    if (sliderVal <= hi) {
      return { text: `理想区间 · ${lo}–${hi}%`, isGood: true };
    }
    return { text: `偏高 · 参考 ${lo}–${hi}%`, isGood: false };
  })();

  const sliderPct = ((sliderVal - config.min) / Math.max(1, config.max - config.min)) * 100;

  const portalTarget =
    typeof document !== 'undefined'
      ? document.getElementById('app-modal-root') ?? document.body
      : null;

  const modalNode = (
    <div className="fixed inset-0 z-[60] t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3.5 t-modal-glass">
        {/* 顶栏（与出生日期弹窗保持统一液态玻璃语言） */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold flex items-center gap-1.5">
            {isSlider ? (
              <Percent className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
            ) : (
              <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
            )}
            <span>{config.label}</span>
            <span className="text-[10px] font-medium opacity-55 tabular-nums">
              {config.min}–{config.max} {config.unit}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            {config.optional && config.value !== undefined && (
              <button
                type="button"
                onClick={() => {
                  onConfirm(undefined);
                  onClose();
                }}
                className="text-xs font-semibold px-2.5 py-1 rounded-full t-card-muted"
                style={{ color: 'var(--t-danger)' }}
              >
                清除
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full t-card-muted"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isSlider ? (
          /* ================= 0% - 100% 液态玻璃滑动选择模式（体脂 / 目标体脂） ================= */
          <div className="space-y-3.5">
            {/* 大字实时数值显示卡 */}
            <div className="t-card-muted rounded-2xl p-4 text-center space-y-1.5 tabular-nums">
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-4xl font-black tracking-tight leading-none">
                  {sliderVal.toFixed(1)}
                </span>
                <span className="text-sm font-bold opacity-65">{config.unit}</span>
              </div>
              {sliderZoneMeta && (
                <div className="flex justify-center">
                  <span
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: sliderZoneMeta.isGood
                        ? 'var(--t-accent-soft)'
                        : 'rgba(201, 68, 58, 0.13)',
                      color: sliderZoneMeta.isGood
                        ? 'var(--t-accent-soft-text)'
                        : 'var(--t-danger)',
                    }}
                  >
                    {sliderZoneMeta.text}
                  </span>
                </div>
              )}
            </div>

            {/* 丝滑液态玻璃自定义滑动条（0% - 100%） */}
            <div className="px-1 space-y-2 select-none">
              <div
                ref={trackRef}
                role="slider"
                aria-label={config.label}
                aria-valuemin={config.min}
                aria-valuemax={config.max}
                aria-valuenow={sliderVal}
                tabIndex={0}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDragging(true);
                  updateSliderFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!isDragging) return;
                  updateSliderFromClientX(e.clientX);
                }}
                onPointerUp={() => setIsDragging(false)}
                onPointerCancel={() => setIsDragging(false)}
                className="relative h-11 flex items-center cursor-pointer touch-none"
              >
                {/* 玻璃底轨 */}
                <div className="w-full h-3 rounded-full t-card-muted relative overflow-hidden">
                  {/* 健康区间浅色带 */}
                  {config.recommendedRange && (
                    <div
                      className="absolute top-0 bottom-0 opacity-30"
                      style={{
                        left: `${config.recommendedRange[0]}%`,
                        width: `${config.recommendedRange[1] - config.recommendedRange[0]}%`,
                        backgroundColor: 'var(--t-protein)',
                      }}
                    />
                  )}
                  {/* 填充高亮轨 */}
                  <div
                    className="absolute left-0 top-0 bottom-0 rounded-full"
                    style={{
                      width: `${sliderPct}%`,
                      backgroundColor: 'var(--t-accent)',
                    }}
                  />
                </div>

                {/* 液态玻璃滑块圆钮 */}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full t-card flex items-center justify-center pointer-events-none transition-transform duration-100 ${
                    isDragging ? 'scale-110' : 'scale-100'
                  }`}
                  style={{
                    left: `${sliderPct}%`,
                    border: '2px solid var(--t-accent)',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: 'var(--t-accent)' }}
                  />
                </div>
              </div>

              {/* 0% - 100% 刻度尺 */}
              <div className="flex items-center justify-between text-[10px] font-semibold opacity-55 tabular-nums px-0.5">
                {SLIDER_TICKS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSliderVal(t)}
                    className="hover:opacity-100 transition"
                  >
                    {t}%
                  </button>
                ))}
              </div>
            </div>

            {/* 精细微调胶囊 + 推荐值直选 */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap tabular-nums">
              {[-5, -1, -0.1, 0.1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => nudgeSlider(delta)}
                  className="flex-1 min-w-[42px] py-1.5 rounded-xl t-card-muted text-[11px] font-bold active:scale-95 transition"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>

            {config.recommendedValue !== undefined && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setSliderVal(config.recommendedValue!)}
                  className="px-3 py-1 rounded-full t-pill-soft text-[11px] font-bold tabular-nums active:scale-95 transition"
                >
                  采用推荐参考 {config.recommendedValue}%
                </button>
              </div>
            )}
          </div>
        ) : (
          /* ================= 应用内置液态玻璃数字键盘模式 ================= */
          <div className="space-y-3">
            {/* 玻璃数值显示屏 */}
            <div className="t-card-muted rounded-2xl px-4 py-3 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <div className="flex items-baseline gap-1 min-w-0">
                  <span
                    className={`text-3xl font-black tracking-tight leading-none ${
                      text ? '' : 'opacity-35'
                    }`}
                  >
                    {text || (config.recommendedValue !== undefined ? String(config.recommendedValue) : '0')}
                  </span>
                  <span
                    className="inline-block w-0.5 h-6 rounded-full animate-pulse ml-0.5 self-center"
                    style={{ backgroundColor: 'var(--t-accent)' }}
                  />
                </div>
                <span className="text-xs font-bold opacity-60 shrink-0">{config.unit}</span>
              </div>

              {/* 步进微调 + 推荐参考胶囊（按字段配置按需展示） */}
              {(!config.hideStepButtons || config.recommendedValue !== undefined) && (
                <div className="flex items-center justify-between gap-1.5 tabular-nums">
                  {!config.hideStepButtons ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => nudgeKeypad(-config.step)}
                        className="px-2.5 py-1 rounded-xl t-card text-[11px] font-bold active:scale-95 transition"
                      >
                        -{config.step}
                      </button>
                      <button
                        type="button"
                        onClick={() => nudgeKeypad(config.step)}
                        className="px-2.5 py-1 rounded-xl t-card text-[11px] font-bold active:scale-95 transition"
                      >
                        +{config.step}
                      </button>
                    </div>
                  ) : (
                    <div />
                  )}

                  {config.recommendedValue !== undefined && (
                    <button
                      type="button"
                      onClick={() => {
                        setText(String(config.recommendedValue));
                        setIsFresh(false);
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded-xl t-pill-soft text-[11px] font-bold active:scale-95 transition"
                    >
                      参考 {config.recommendedValue} {config.unit}
                    </button>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="text-[11px] font-semibold px-1" style={{ color: 'var(--t-danger)' }}>
                {errorMsg}
              </div>
            )}

            {/* 3×4 液态玻璃定制按键区（同步用户自定义键盘大小与键位大小，pointerDown 零延迟） */}
            {(() => {
              const kb = keyboardScale / 100;
              const ky = keyScale / 100;
              const btnH = Math.round(Math.max(38, Math.min(68, 48 * kb * (0.45 + 0.55 * ky))));
              const btnFont = Number(Math.max(15, Math.min(26, 18 * (0.35 + 0.65 * ky))).toFixed(1));
              const gapPx = Math.max(4, Math.min(12, Math.round(8 - (ky - 1) * 10)));
              const radiusPx = Math.max(10, Math.min(18, Math.round(14 * (0.5 + 0.5 * ky))));
              const keyBtnStyle: React.CSSProperties = {
                height: `${btnH}px`,
                fontSize: `${btnFont}px`,
                borderRadius: `${radiusPx}px`,
              };
              const onPadDown = (k: string) => (e: React.PointerEvent) => {
                e.preventDefault();
                e.stopPropagation();
                handleKeyPress(k);
              };
              const swallowPadClick = (e: React.MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
              };
              return (
                <div
                  className="grid grid-cols-3 tabular-nums select-none"
                  style={{ gap: `${gapPx}px` }}
                >
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onPointerDown={onPadDown(digit)}
                      onClick={swallowPadClick}
                      style={keyBtnStyle}
                      className="ime-key font-extrabold flex items-center justify-center"
                    >
                      {digit}
                    </button>
                  ))}

                  {config.allowDecimal ? (
                    <button
                      type="button"
                      onPointerDown={onPadDown('.')}
                      onClick={swallowPadClick}
                      style={keyBtnStyle}
                      className="ime-key font-extrabold flex items-center justify-center"
                    >
                      .
                    </button>
                  ) : (
                    <button
                      type="button"
                      onPointerDown={onPadDown('clear')}
                      onClick={swallowPadClick}
                      style={{ ...keyBtnStyle, fontSize: '12px' }}
                      className="ime-key-fn font-bold opacity-80 flex items-center justify-center"
                    >
                      清空
                    </button>
                  )}

                  <button
                    type="button"
                    onPointerDown={onPadDown('0')}
                    onClick={swallowPadClick}
                    style={keyBtnStyle}
                    className="ime-key font-extrabold flex items-center justify-center"
                  >
                    0
                  </button>

                  <button
                    type="button"
                    onPointerDown={onPadDown('back')}
                    onClick={swallowPadClick}
                    style={keyBtnStyle}
                    className="ime-key-fn flex items-center justify-center"
                    aria-label="退格"
                  >
                    <Delete className="w-5 h-5 opacity-75" />
                  </button>
                </div>
              );
            })()}
          </div>
        )}

        {/* 底部确认栏（全局数字与滑块输入均隐藏左下角“已填/已选”文案，保持简洁） */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-2xl t-btn-accent text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition"
          >
            <Check className="w-3.5 h-3.5" /> 确定
          </button>
        </div>
      </div>
    </div>
  );

  return portalTarget ? createPortal(modalNode, portalTarget) : modalNode;
};
