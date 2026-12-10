import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Delete,
  SlidersHorizontal,
} from 'lucide-react';
import type { FoodItem, VisionApiSettings } from '../types/health';
import {
  buildFoodPinyinIndex,
  queryPinyinCandidatesRich,
  type ImeCandidateItem,
} from '../data/pinyinDict';
import {
  getEffectiveKeyboardScaleFactor,
  getEffectiveKeyScaleFactor,
  resetKeyboardPrefs,
  setKeyboardPrefs,
  useKeyboardPrefs,
} from '../services/keyboardPrefs';
import {
  recordImeCandidateUsage,
  useImeFreqVersion,
} from '../services/imeFreqStore';
import { usePinyinDictVersion } from '../services/imeAssetLoader';

/**
 * 移动端幽灵点击（Ghost Click）隔离护盾：
 * 当键盘按键响应 pointerdown、或点击收起/展开导致后方或新展开区域元素移至同一坐标时，
 * 拦截随后由移动端浏览器补发的延迟合成 click，彻底杜绝穿透点击到后方 AI 按钮或列表项。
 */
function installGhostClickShield(clientX: number, clientY: number, durationMs = 420) {
  const guard = (ev: MouseEvent) => {
    const isSyntheticZero = ev.clientX === 0 && ev.clientY === 0;
    const nearOrigin =
      Math.abs(ev.clientX - clientX) <= 64 && Math.abs(ev.clientY - clientY) <= 64;
    if (isSyntheticZero || nearOrigin) {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
    }
  };
  window.addEventListener('click', guard, true);
  window.setTimeout(() => {
    window.removeEventListener('click', guard, true);
  }, durationMs);
}

const swallowClick = (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

export type ImeMode = 'qwerty' | 'numeric';

interface AppImeKeyboardProps {
  isOpen: boolean;
  value: string;
  onChange: (next: string) => void;
  onClose: () => void;
  onSubmit?: () => void;
  submitLabel?: string;
  foods?: FoodItem[];
  visionSettings?: VisionApiSettings;
  defaultMode?: ImeMode;
}

const EMPTY_FOODS: FoodItem[] = [];

const QWERTY_ROWS: string[][] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const NUM_LEFT_SYMBOLS = ['%', 'g', 'ml', '/'];
const NUM_GRID_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', '-'],
];

const AppImeKeyboardInner: React.FC<AppImeKeyboardProps> = ({
  isOpen,
  value,
  onChange,
  onClose,
  foods = EMPTY_FOODS,
}) => {
  const { keyboardScale, keyScale } = useKeyboardPrefs();
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== 'undefined'
      ? Math.round(window.visualViewport?.height || window.innerHeight || 760)
      : 760
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      const h = Math.round(window.visualViewport?.height || window.innerHeight || 760);
      setViewportH((prev) => (Math.abs(prev - h) >= 2 ? h : prev));
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, []);
  const freqVer = useImeFreqVersion();
  const dictVer = usePinyinDictVersion();

  const [mode, setMode] = useState<ImeMode>('qwerty');
  const [lang, setLang] = useState<'cn' | 'en'>('cn');
  const [shift, setShift] = useState(false);
  const [showSizePanel, setShowSizePanel] = useState(false);

  // 中文逐字/多段预选前缀（如输入 mala 选“麻” -> “麻la”；输入 nizaigansm 选“腻在” -> “腻在gansm”）
  const [preCommitted, setPreCommitted] = useState('');
  const [composing, setComposing] = useState('');

  const valueRef = useRef(value);
  valueRef.current = value;
  const preCommittedRef = useRef(preCommitted);
  preCommittedRef.current = preCommitted;
  const composingRef = useRef(composing);
  composingRef.current = composing;
  const candidateStripRef = useRef<HTMLDivElement | null>(null);

  const bsTimeoutRef = useRef<number | null>(null);
  const bsIntervalRef = useRef<number | null>(null);

  const phraseIndex = useMemo(() => buildFoodPinyinIndex(foods), [foods]);

  useEffect(() => {
    if (isOpen) {
      setMode('qwerty');
    }
  }, [isOpen]);

  const dims = useMemo(() => {
    const kb = getEffectiveKeyboardScaleFactor(keyboardScale);
    const ky = getEffectiveKeyScaleFactor(keyScale);
    const rawQwertyKeyH = Math.max(30, Math.min(72, 38 * kb * (0.45 + 0.55 * ky)));
    const rawBottomKeyH = Math.max(32, Math.min(68, 38 * kb * (0.5 + 0.5 * ky)));
    const rawNumKeyH = Math.max(34, Math.min(74, 42 * kb * (0.45 + 0.55 * ky)));
    const rawRowGap = Math.max(4, Math.min(13, 6 * kb));
    const rawDockPadTop = Math.max(4, Math.min(9, 5.5 * kb));
    const rawDockPadBottom = Math.max(4, Math.min(7, 4.5 * kb));

    // 按当前真实视口高度（兼容手机浏览器地址栏压缩高度）施加安全上限，确保放大至 125% 时底部牢牢锚定且永不裁切
    const maxRowsBudget = Math.max(152, Math.floor(viewportH * 0.44));
    const desiredRowsH = rawQwertyKeyH * 3 + rawBottomKeyH + rawRowGap * 3;
    const fitRatio = desiredRowsH > maxRowsBudget ? maxRowsBudget / desiredRowsH : 1;

    const qwertyKeyH = Math.round(rawQwertyKeyH * fitRatio);
    const bottomKeyH = Math.round(rawBottomKeyH * fitRatio);
    const numKeyH = Math.round(rawNumKeyH * fitRatio);
    const keyGapX = Math.max(2, Math.min(8, Math.round(5.5 - (ky - 1) * 10)));
    const rowGap = Math.max(3, Math.round(rawRowGap * fitRatio));
    const dockPadX = Math.max(3, Math.min(16, Math.round(10 - (kb - 1) * 12)));
    const dockPadTop = Math.max(4, Math.round(rawDockPadTop * fitRatio));
    const dockPadBottom = Math.max(4, Math.round(rawDockPadBottom * fitRatio));
    const keyFontPx = Number(
      Math.max(12.5, Math.min(24, 15.5 * (0.35 + 0.65 * ky) * Math.min(1, fitRatio + 0.08))).toFixed(1)
    );
    const keyRadius = Math.max(8, Math.min(18, Math.round(11 * (0.5 + 0.5 * ky))));

    return {
      qwertyKeyH,
      bottomKeyH,
      numKeyH,
      keyGapX,
      rowGap,
      dockPadX,
      dockPadTop,
      dockPadBottom,
      keyFontPx,
      keyRadius,
    };
  }, [keyboardScale, keyScale, viewportH]);

  const stopBackspaceRepeat = useCallback(() => {
    if (bsTimeoutRef.current !== null) {
      window.clearTimeout(bsTimeoutRef.current);
      bsTimeoutRef.current = null;
    }
    if (bsIntervalRef.current !== null) {
      window.clearInterval(bsIntervalRef.current);
      bsIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopBackspaceRepeat();
      setPreCommitted('');
      setComposing('');
      setShowSizePanel(false);
    }
  }, [isOpen, stopBackspaceRepeat]);

  useEffect(() => {
    if (candidateStripRef.current) {
      candidateStripRef.current.scrollLeft = 0;
    }
  }, [composing, preCommitted, mode]);

  useEffect(() => () => stopBackspaceRepeat(), [stopBackspaceRepeat]);

  const activeCandidates = useMemo<ImeCandidateItem[]>(() => {
    void freqVer;
    void dictVer;
    if (mode !== 'qwerty' || lang !== 'cn' || !composing) return [];
    return queryPinyinCandidatesRich(composing, phraseIndex, 100);
  }, [mode, lang, composing, phraseIndex, freqVer, dictVer]);

  if (!isOpen) return null;

  const appendText = (text: string) => {
    if (!text) return;
    const next = valueRef.current + text;
    valueRef.current = next;
    onChange(next);
  };

  const deleteLastChar = () => {
    const cur = valueRef.current;
    if (!cur) return;
    const chars = Array.from(cur);
    chars.pop();
    const next = chars.join('');
    valueRef.current = next;
    onChange(next);
  };

  const commitRawText = (text: string, trackUsage = true) => {
    if (text) {
      appendText(text);
      if (trackUsage) recordImeCandidateUsage(text);
    }
    setPreCommitted('');
    setComposing('');
  };

  const selectCandidateItem = (item: ImeCandidateItem) => {
    const curComp = composingRef.current;
    const consumed = Math.max(0, Math.min(curComp.length, item.consumedLen));
    const remaining = curComp.slice(consumed).replace(/^'+/, '');

    if (remaining.length > 0) {
      setPreCommitted((prev) => prev + item.text);
      setComposing(remaining);
      return;
    }

    const fullText = preCommittedRef.current + item.text;
    commitRawText(fullText, true);
  };

  const switchMode = (nextMode: ImeMode) => {
    if (composingRef.current || preCommittedRef.current) {
      const tail =
        activeCandidates.length > 0
          ? activeCandidates[0].text
          : lang === 'en'
            ? composingRef.current
            : '';
      const flushed = preCommittedRef.current + tail;
      if (flushed) appendText(flushed);
      setPreCommitted('');
      setComposing('');
    }
    setMode(nextMode);
  };

  const toggleLanguage = () => {
    if (composingRef.current || preCommittedRef.current) {
      const tail = activeCandidates[0]?.text ?? composingRef.current;
      appendText(preCommittedRef.current + tail);
      setPreCommitted('');
      setComposing('');
    }
    if (lang === 'cn') {
      setLang('en');
      if (mode === 'numeric') setMode('qwerty');
    } else {
      setLang('cn');
      if (mode === 'numeric') setMode('qwerty');
    }
  };

  const handleQwertyKey = (rawLetter: string) => {
    if (lang === 'en') {
      const ch = shift ? rawLetter.toUpperCase() : rawLetter;
      appendText(ch);
      if (shift) setShift(false);
      return;
    }
    setComposing((prev) => (prev.length < 32 ? prev + rawLetter : prev));
  };

  const performBackspaceOnce = () => {
    if (composingRef.current.length > 0) {
      setComposing((prev) => prev.slice(0, -1));
      return;
    }
    if (preCommittedRef.current.length > 0) {
      const chars = Array.from(preCommittedRef.current);
      chars.pop();
      setPreCommitted(chars.join(''));
      return;
    }
    deleteLastChar();
  };

  const startBackspaceHold = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    installGhostClickShield(e.clientX, e.clientY, 360);
    stopBackspaceRepeat();
    performBackspaceOnce();
    bsTimeoutRef.current = window.setTimeout(() => {
      bsIntervalRef.current = window.setInterval(() => {
        if (composingRef.current.length > 0) {
          setComposing((prev) => prev.slice(0, -1));
        } else if (preCommittedRef.current.length > 0) {
          const chars = Array.from(preCommittedRef.current);
          chars.pop();
          setPreCommitted(chars.join(''));
        } else {
          deleteLastChar();
        }
      }, 65);
    }, 340);
  };

  const handleSpace = () => {
    if (composingRef.current || preCommittedRef.current) {
      if (activeCandidates.length > 0) {
        selectCandidateItem(activeCandidates[0]);
      } else {
        commitRawText(preCommittedRef.current + composingRef.current, false);
      }
      return;
    }
    appendText(' ');
  };

  const tap = (fn: () => void) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    installGhostClickShield(e.clientX, e.clientY, 360);
    fn();
  };

  const keyStyle: React.CSSProperties = {
    height: `${dims.qwertyKeyH}px`,
    fontSize: `${dims.keyFontPx}px`,
    borderRadius: `${dims.keyRadius}px`,
  };

  const bottomKeyStyle: React.CSSProperties = {
    height: `${dims.bottomKeyH}px`,
    borderRadius: `${dims.keyRadius}px`,
  };

  const showCandidateBar =
    Boolean(composing) || Boolean(preCommitted) || activeCandidates.length > 0;

  return (
    <div
      data-app-ime-open="true"
      data-no-sheet-drag="true"
      className="shrink-0 ime-dock select-none touch-manipulation relative z-20"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        paddingLeft: `${dims.dockPadX}px`,
        paddingRight: `${dims.dockPadX}px`,
        paddingTop: `${dims.dockPadTop}px`,
        paddingBottom: `max(${dims.dockPadBottom}px, env(safe-area-inset-bottom, 0px))`,
      }}
    >
      {/* 精简固定高度顶栏：输入时在左设置与右收起之间原地展示拼音与候选词，键位永不下移 */}
      <div className="h-[34px] flex items-center gap-1.5 mb-1.5">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            installGhostClickShield(e.clientX, e.clientY);
            setShowSizePanel((v) => !v);
          }}
          aria-label="自定义键盘与键位大小"
          className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center transition-colors ${
            showSizePanel ? 't-btn-accent' : 'ime-surface'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
        </button>

        {showCandidateBar ? (
          <div className="flex-1 min-w-0 h-full rounded-2xl px-1.5 ime-surface flex items-center gap-1 overflow-hidden">
            {(preCommitted || composing) && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  installGhostClickShield(e.clientX, e.clientY, 360);
                  commitRawText(preCommitted + composing, false);
                }}
                className="shrink-0 max-w-[92px] truncate px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide"
                style={{
                  background: 'color-mix(in srgb, var(--t-accent) 16%, transparent)',
                  color: 'var(--t-accent)',
                }}
              >
                {`${preCommitted}${composing}`}
              </button>
            )}
            <div
              ref={candidateStripRef}
              className="flex-1 min-w-0 h-full flex items-center gap-1 overflow-x-auto no-scrollbar touch-pan-x"
            >
              {activeCandidates.map((cand, idx) => (
                <button
                  key={`${cand.text}-${idx}`}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    installGhostClickShield(e.clientX, e.clientY, 360);
                    selectCandidateItem(cand);
                  }}
                  className="shrink-0 px-2 py-0.5 rounded-xl text-[13px] font-medium ime-key-fn active:scale-95"
                >
                  {cand.text}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-w-0" />
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            installGhostClickShield(e.clientX, e.clientY, 480);
            if (composingRef.current || preCommittedRef.current) {
              const tail = activeCandidates[0]?.text ?? composingRef.current;
              appendText(preCommittedRef.current + tail);
              setPreCommitted('');
              setComposing('');
            }
            onClose();
          }}
          aria-label="收起键盘"
          className="w-7 h-7 rounded-full shrink-0 ime-surface flex items-center justify-center"
        >
          <ChevronDown className="w-4 h-4 opacity-75" />
        </button>
      </div>

      {/* 自定义键盘大小 / 键位大小滑块面板（向上浮层展示，避免顶推下方按键） */}
      {showSizePanel && (
        <div
          className="absolute left-2 right-2 bottom-full mb-1.5 rounded-2xl px-3 py-2.5 t-modal-glass shadow-xl space-y-2 text-[11px] tabular-nums z-30"
          style={{ border: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold opacity-80">键盘尺寸自定义</span>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                installGhostClickShield(e.clientX, e.clientY);
                resetKeyboardPrefs();
              }}
              className="text-[10px] font-semibold opacity-70 hover:opacity-100"
              style={{ color: 'var(--t-accent)' }}
            >
              恢复默认
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 opacity-70">键盘大小</span>
            <input
              type="range"
              min={80}
              max={125}
              step={5}
              value={keyboardScale}
              onChange={(e) => setKeyboardPrefs({ keyboardScale: Number(e.target.value) })}
              className="flex-1 h-1.5 rounded-full cursor-pointer"
              style={{ accentColor: 'var(--t-accent)' }}
            />
            <span className="w-10 text-right font-bold">{keyboardScale}%</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 opacity-70">键位大小</span>
            <input
              type="range"
              min={80}
              max={125}
              step={5}
              value={keyScale}
              onChange={(e) => setKeyboardPrefs({ keyScale: Number(e.target.value) })}
              className="flex-1 h-1.5 rounded-full cursor-pointer"
              style={{ accentColor: 'var(--t-accent)' }}
            />
            <span className="w-10 text-right font-bold">{keyScale}%</span>
          </div>
        </div>
      )}

      {/* 1. 拼音/英文 全键盘 */}
      {mode === 'qwerty' && (
        <div className="flex flex-col" style={{ gap: `${dims.rowGap}px` }}>
          <div className="grid grid-cols-10" style={{ gap: `${dims.keyGapX}px` }}>
            {QWERTY_ROWS[0].map((k) => (
              <button
                key={k}
                type="button"
                onPointerDown={tap(() => handleQwertyKey(k))}
                onClick={swallowClick}
                style={keyStyle}
                className="ime-key font-medium flex items-center justify-center"
              >
                {lang === 'en' && shift ? k.toUpperCase() : k}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-9 px-2.5" style={{ gap: `${dims.keyGapX}px` }}>
            {QWERTY_ROWS[1].map((k) => (
              <button
                key={k}
                type="button"
                onPointerDown={tap(() => handleQwertyKey(k))}
                onClick={swallowClick}
                style={keyStyle}
                className="ime-key font-medium flex items-center justify-center"
              >
                {lang === 'en' && shift ? k.toUpperCase() : k}
              </button>
            ))}
          </div>

          <div className="flex items-center" style={{ gap: `${dims.keyGapX}px` }}>
            <button
              type="button"
              onPointerDown={tap(() => {
                if (lang === 'en') {
                  setShift((v) => !v);
                } else if (composingRef.current) {
                  setComposing((p) => (p.endsWith("'") ? p : `${p}'`));
                } else {
                  setLang('en');
                }
              })}
              onClick={swallowClick}
              style={{ ...keyStyle, fontSize: '12px' }}
              className={`w-11 shrink-0 font-semibold flex items-center justify-center ${
                lang === 'en' && shift ? 't-btn-accent' : 'ime-key-fn'
              }`}
            >
              {lang === 'en' ? <ArrowUp className="w-4 h-4" /> : '分词'}
            </button>
            <div className="flex-1 grid grid-cols-7" style={{ gap: `${dims.keyGapX}px` }}>
              {QWERTY_ROWS[2].map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={tap(() => handleQwertyKey(k))}
                  onClick={swallowClick}
                  style={keyStyle}
                  className="ime-key font-medium flex items-center justify-center"
                >
                  {lang === 'en' && shift ? k.toUpperCase() : k}
                </button>
              ))}
            </div>
            <button
              type="button"
              onPointerDown={startBackspaceHold}
              onPointerUp={stopBackspaceRepeat}
              onPointerLeave={stopBackspaceRepeat}
              onPointerCancel={stopBackspaceRepeat}
              onClick={swallowClick}
              aria-label="退格"
              style={keyStyle}
              className="w-11 shrink-0 ime-key-fn flex items-center justify-center"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          {/* 底部功能行（123 / 中文-EN / 宽空格 / 清空） */}
          <div className="flex items-center" style={{ gap: `${dims.keyGapX + 1}px` }}>
            <button
              type="button"
              onPointerDown={tap(() => switchMode('numeric'))}
              onClick={swallowClick}
              style={bottomKeyStyle}
              className="w-13 shrink-0 ime-key-fn text-xs font-semibold flex items-center justify-center"
            >
              123
            </button>
            <button
              type="button"
              onPointerDown={tap(toggleLanguage)}
              onClick={swallowClick}
              style={bottomKeyStyle}
              className="w-12 shrink-0 ime-key-fn text-xs font-semibold flex items-center justify-center"
            >
              {lang === 'cn' ? '中文' : 'EN'}
            </button>
            <button
              type="button"
              onPointerDown={tap(handleSpace)}
              onClick={swallowClick}
              style={bottomKeyStyle}
              className="flex-1 ime-key text-xs font-medium opacity-85 flex items-center justify-center"
            >
              {(composing || preCommitted) && activeCandidates[0]
                ? `选“${preCommitted}${activeCandidates[0].text}”`
                : '空格'}
            </button>
            <button
              type="button"
              onPointerDown={tap(() => {
                if (composingRef.current || preCommittedRef.current) {
                  setPreCommitted('');
                  setComposing('');
                } else {
                  onChange('');
                }
              })}
              onClick={swallowClick}
              style={bottomKeyStyle}
              className="w-14 shrink-0 ime-key-fn text-xs font-semibold opacity-75 flex items-center justify-center"
            >
              清空
            </button>
          </div>
        </div>
      )}

      {/* 2. 数字与常用单位键盘 */}
      {mode === 'numeric' && (
        <div
          className="grid grid-cols-[52px_1fr_56px]"
          style={{ gap: `${dims.keyGapX + 1}px` }}
        >
          <div className="flex flex-col" style={{ gap: `${dims.rowGap}px` }}>
            {NUM_LEFT_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                onPointerDown={tap(() => appendText(sym))}
                onClick={swallowClick}
                style={{
                  height: `${dims.numKeyH}px`,
                  borderRadius: `${dims.keyRadius}px`,
                }}
                className="ime-key-fn text-xs font-semibold flex items-center justify-center"
              >
                {sym}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3" style={{ gap: `${dims.keyGapX + 1}px` }}>
            {NUM_GRID_ROWS.flat().map((num) => (
              <button
                key={num}
                type="button"
                onPointerDown={tap(() => appendText(num))}
                onClick={swallowClick}
                style={{
                  height: `${dims.numKeyH}px`,
                  fontSize: `${dims.keyFontPx + 2}px`,
                  borderRadius: `${dims.keyRadius}px`,
                }}
                className="ime-key font-semibold tabular-nums flex items-center justify-center"
              >
                {num}
              </button>
            ))}
          </div>

          <div className="flex flex-col" style={{ gap: `${dims.rowGap}px` }}>
            <button
              type="button"
              onPointerDown={startBackspaceHold}
              onPointerUp={stopBackspaceRepeat}
              onPointerLeave={stopBackspaceRepeat}
              onPointerCancel={stopBackspaceRepeat}
              onClick={swallowClick}
              aria-label="退格"
              style={{ borderRadius: `${dims.keyRadius}px` }}
              className="flex-1 ime-key-fn flex items-center justify-center"
            >
              <Delete className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={tap(() => onChange(''))}
              onClick={swallowClick}
              style={{ borderRadius: `${dims.keyRadius}px` }}
              className="flex-1 ime-key-fn text-xs font-semibold opacity-75 flex items-center justify-center"
            >
              清空
            </button>
            <button
              type="button"
              onPointerDown={tap(() => switchMode('qwerty'))}
              onClick={swallowClick}
              style={{ borderRadius: `${dims.keyRadius}px` }}
              className="flex-1 ime-key-fn text-xs font-bold flex items-center justify-center"
            >
              返回
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const AppImeKeyboard = memo(AppImeKeyboardInner);
