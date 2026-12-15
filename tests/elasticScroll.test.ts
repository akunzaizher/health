import test from 'node:test';
import assert from 'node:assert/strict';
import { stepElasticGesture } from '../src/utils/elasticScrollMath';
import {
  findTouchById,
  hasTouchId,
  resolveVerticalTouchEnd,
  shouldEndPrimaryTouch,
} from '../src/utils/touchTracking';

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

test('primary touch tracking keeps active drag alive when a secondary finger touches or lifts, and settles cleanly without freezing', () => {
  const f1 = { identifier: 10, clientX: 180, clientY: 300 };
  const f2 = { identifier: 22, clientX: 60, clientY: 520 };

  // Primary finger lookup ignores touch list ordering
  assert.deepEqual(findTouchById([f2, f1], 10), f1);
  assert.equal(hasTouchId([f2, f1], 22), true);
  assert.equal(findTouchById([f2], 10), null);

  // Secondary finger lifts while primary finger stays down -> do NOT end drag
  assert.equal(
    shouldEndPrimaryTouch({ touches: [f1], changedTouches: [f2] }, 10),
    false
  );

  // Primary finger lifts while secondary finger stays down -> end drag and snap/commit immediately
  assert.equal(
    shouldEndPrimaryTouch({ touches: [f2], changedTouches: [f1] }, 10),
    true
  );

  // All fingers lift -> end drag
  assert.equal(
    shouldEndPrimaryTouch({ touches: [], changedTouches: [f1, f2] }, 10),
    true
  );

  // Inactive gesture ignores stray touchend
  assert.equal(
    shouldEndPrimaryTouch({ touches: [], changedTouches: [f2] }, null),
    false
  );
});

test('vertical touch tracking relays seamlessly to remaining finger when primary lifts, and ends when screen is clear', () => {
  const f1 = { identifier: 1, clientX: 200, clientY: 400 };
  const f2 = { identifier: 2, clientX: 210, clientY: 540 };

  // Secondary finger lifts -> ignore, keep primary
  assert.deepEqual(
    resolveVerticalTouchEnd({ touches: [f1], changedTouches: [f2] }, 1),
    { kind: 'ignore' }
  );

  // Primary finger lifts while secondary stays -> relay to f2 for zero-jump continuous scroll
  assert.deepEqual(
    resolveVerticalTouchEnd({ touches: [f2], changedTouches: [f1] }, 1),
    { kind: 'relay', nextTouch: f2 }
  );

  // Last finger lifts -> end and run spring-back/momentum
  assert.deepEqual(
    resolveVerticalTouchEnd({ touches: [], changedTouches: [f2] }, 2),
    { kind: 'end' }
  );
});
