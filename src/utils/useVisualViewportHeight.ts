import { useEffect, useRef, useState } from 'react';

export interface VisualViewportBox {
  height: number;
  offsetTop: number;
  isKeyboardOpen: boolean;
}

/**
 * 精准跟踪移动端软键盘弹出/收起后的实际可视视口高度与偏移：
 * - 配合自适应内容高度（max-h），软键盘弹出时紧贴键盘上方绝不掉入键盘后方；
 * - 软键盘收起且搜索结果较少时，弹窗自然贴合内容高度，底部无大片空白。
 */
export function useVisualViewportBox(active: boolean): VisualViewportBox | null {
  const [box, setBox] = useState<VisualViewportBox | null>(null);
  const fullHeightRef = useRef<number>(0);

  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      setBox(null);
      return;
    }

    fullHeightRef.current = Math.max(
      window.innerHeight,
      window.visualViewport?.height ?? 0
    );

    const update = () => {
      const vv = window.visualViewport;
      if (vv) {
        const curH = Math.round(vv.height);
        if (curH > fullHeightRef.current) {
          fullHeightRef.current = curH;
        }
        const isKeyboardOpen = fullHeightRef.current - curH > 120;
        setBox({
          height: curH,
          offsetTop: Math.round(vv.offsetTop),
          isKeyboardOpen,
        });
      } else {
        setBox({
          height: window.innerHeight,
          offsetTop: 0,
          isKeyboardOpen: false,
        });
      }
    };

    update();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [active]);

  return box;
}
