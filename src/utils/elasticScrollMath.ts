export const ELASTIC_MAX_PULL = 90;
export const ELASTIC_DAMP_FACTOR = 175;
export const ELASTIC_EDGE_EPS = 4;

export function dampElasticPull(delta: number): number {
  if (delta === 0) return 0;
  return (
    Math.sign(delta) *
    (ELASTIC_MAX_PULL * (1 - Math.exp(-Math.abs(delta) / ELASTIC_DAMP_FACTOR)))
  );
}

export interface ElasticGestureInput {
  scrollTop: number;
  maxScroll: number;
  rawOverscroll: number;
  /** 本帧手指纵向位移（curY - lastY）：正值=手指向下拖，负值=手指向上拖 */
  stepY: number;
}

export interface ElasticGestureOutput {
  scrollTop: number;
  rawOverscroll: number;
  pullY: number;
}

/**
 * 连续不松手物理滚动状态机：
 * - 当手指按住滑到顶部或底部进入阻尼回弹后，不松手直接反向或反复上下拖拽时，
 *   无缝回退弹性位移并继续驱动真实 scrollTop 滚动，甚至可一路跨到另一端再次进入弹性回弹，绝不锁死。
 */
export function stepElasticGesture(input: ElasticGestureInput): ElasticGestureOutput {
  const maxScroll = Math.max(0, input.maxScroll);
  const { stepY } = input;
  let scrollTop = Math.max(0, Math.min(maxScroll, input.scrollTop));
  let rawOverscroll = input.rawOverscroll;

  if (maxScroll <= ELASTIC_EDGE_EPS) {
    rawOverscroll += stepY;
    return {
      scrollTop: 0,
      rawOverscroll,
      pullY: dampElasticPull(rawOverscroll),
    };
  }

  if (rawOverscroll > 0) {
    // 当前处于顶部下拉弹性态
    const remain = rawOverscroll + stepY;
    if (remain >= 0) {
      rawOverscroll = remain;
      scrollTop = 0;
    } else {
      // 反向向上拖过 0 点，剩余行程无缝转入向下滚动 scrollTop
      const wantedScroll = -remain;
      if (wantedScroll <= maxScroll) {
        scrollTop = wantedScroll;
        rawOverscroll = 0;
      } else {
        scrollTop = maxScroll;
        rawOverscroll = -(wantedScroll - maxScroll);
      }
    }
  } else if (rawOverscroll < 0) {
    // 当前处于底部上拉弹性态
    const remain = rawOverscroll + stepY;
    if (remain <= 0) {
      rawOverscroll = remain;
      scrollTop = maxScroll;
    } else {
      // 反向向下拖过 0 点，剩余行程无缝转入向上滚动 scrollTop
      const wantedScroll = maxScroll - remain;
      if (wantedScroll >= 0) {
        scrollTop = wantedScroll;
        rawOverscroll = 0;
      } else {
        scrollTop = 0;
        rawOverscroll = -wantedScroll;
      }
    }
  } else {
    // 常规滚动区间：手指向上（stepY < 0）增加 scrollTop，手指向下（stepY > 0）减少 scrollTop
    const wantedScroll = scrollTop - stepY;
    if (wantedScroll < 0) {
      scrollTop = 0;
      rawOverscroll = -wantedScroll;
    } else if (wantedScroll > maxScroll) {
      scrollTop = maxScroll;
      rawOverscroll = -(wantedScroll - maxScroll);
    } else {
      scrollTop = wantedScroll;
      rawOverscroll = 0;
    }
  }

  return {
    scrollTop,
    rawOverscroll,
    pullY: rawOverscroll === 0 ? 0 : dampElasticPull(rawOverscroll),
  };
}
