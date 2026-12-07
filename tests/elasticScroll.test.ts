import test from 'node:test';
import assert from 'node:assert/strict';
import { stepElasticGesture } from '../src/utils/elasticScrollMath';

test('continuous drag past top edge reverses smoothly into normal scroll and all the way to bottom without lifting finger', () => {
  const maxScroll = 600;
  let scrollTop = 0;
  let rawOverscroll = 0;

  // 1. At top, pull finger DOWN 50px -> enters top overscroll
  let out = stepElasticGesture({ scrollTop, maxScroll, rawOverscroll, stepY: 50 });
  scrollTop = out.scrollTop;
  rawOverscroll = out.rawOverscroll;
  assert.equal(scrollTop, 0);
  assert.equal(rawOverscroll, 50);
  assert.ok(out.pullY > 0);

  // 2. Without lifting finger, slide UP 150px -> unwinds 50px top overscroll, then scrolls down 100px
  out = stepElasticGesture({ scrollTop, maxScroll, rawOverscroll, stepY: -150 });
  scrollTop = out.scrollTop;
  rawOverscroll = out.rawOverscroll;
  assert.equal(rawOverscroll, 0);
  assert.equal(out.pullY, 0);
  assert.equal(scrollTop, 100);

  // 3. Keep sliding UP 560px -> reaches bottom (600) and overscrolls -60px
  out = stepElasticGesture({ scrollTop, maxScroll, rawOverscroll, stepY: -560 });
  scrollTop = out.scrollTop;
  rawOverscroll = out.rawOverscroll;
  assert.equal(scrollTop, 600);
  assert.equal(rawOverscroll, -60);
  assert.ok(out.pullY < 0);

  // 4. STILL without lifting finger, reverse DOWN 260px -> unwinds -60px bottom overscroll, scrolls up to 400
  out = stepElasticGesture({ scrollTop, maxScroll, rawOverscroll, stepY: 260 });
  scrollTop = out.scrollTop;
  rawOverscroll = out.rawOverscroll;
  assert.equal(rawOverscroll, 0);
  assert.equal(out.pullY, 0);
  assert.equal(scrollTop, 400);

  // 5. Keep dragging DOWN 450px -> reaches top (0) and re-enters top overscroll +50px
  out = stepElasticGesture({ scrollTop, maxScroll, rawOverscroll, stepY: 450 });
  assert.equal(out.scrollTop, 0);
  assert.equal(out.rawOverscroll, 50);
  assert.ok(out.pullY > 0);
});

test('single-screen content allows continuous up and down rubber-band dragging without lifting', () => {
  let out = stepElasticGesture({ scrollTop: 0, maxScroll: 0, rawOverscroll: 0, stepY: 80 });
  assert.equal(out.scrollTop, 0);
  assert.ok(out.pullY > 0);

  out = stepElasticGesture({
    scrollTop: out.scrollTop,
    maxScroll: 0,
    rawOverscroll: out.rawOverscroll,
    stepY: -160,
  });
  assert.equal(out.scrollTop, 0);
  assert.equal(out.rawOverscroll, -80);
  assert.ok(out.pullY < 0);
});
