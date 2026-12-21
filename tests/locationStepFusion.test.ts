import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KalmanLocationFilter,
  LocationStepFusionEngine,
  estimateDefaultStrideM,
  haversineDistanceMeters,
} from '../src/services/locationStepFusion';
import { estimateStepDistanceKm } from '../src/services/pedometerService';

const BASE_LAT = 31.2304;
const BASE_LON = 121.4737;

function offsetLatMeters(lat: number, northMeters: number): number {
  return lat + northMeters / 111_320;
}

test('haversineDistanceMeters and KalmanLocationFilter smooth jitter and reject outliers', () => {
  const d100 = haversineDistanceMeters(BASE_LAT, BASE_LON, offsetLatMeters(BASE_LAT, 100), BASE_LON);
  assert.ok(d100 > 99 && d100 < 101, `expected ~100m, got ${d100}`);

  const filter = new KalmanLocationFilter(3.0);
  const t0 = 1_000_000;

  const first = filter.update({ latitude: BASE_LAT, longitude: BASE_LON, accuracyM: 8, timestampMs: t0 });
  assert.equal(first.accepted, true);

  // Poor accuracy (>45m) rejected
  const poor = filter.update({
    latitude: offsetLatMeters(BASE_LAT, 50),
    longitude: BASE_LON,
    accuracyM: 60,
    timestampMs: t0 + 2000,
  });
  assert.equal(poor.accepted, false);

  // Teleport outlier (>45 m/s) rejected
  const jump = filter.update({
    latitude: offsetLatMeters(BASE_LAT, 500),
    longitude: BASE_LON,
    accuracyM: 8,
    timestampMs: t0 + 2000,
  });
  assert.equal(jump.accepted, false);

  // Normal walking fix accepted and smoothed
  const walk = filter.update({
    latitude: offsetLatMeters(BASE_LAT, 6),
    longitude: BASE_LON,
    accuracyM: 6,
    speedMps: 1.5,
    timestampMs: t0 + 4000,
  });
  assert.equal(walk.accepted, true);
  assert.ok(walk.stepDistM > 2 && walk.stepDistM < 6.5);
  assert.ok(walk.speedMps > 0.8 && walk.speedMps < 2.5);
});

test('LocationStepFusionEngine activates vehicle suppression after sustained >=4.8 m/s and recovers after slowing', () => {
  const engine = new LocationStepFusionEngine({ heightCm: 175 });
  const t0 = 2_000_000;

  // High speed (10 m/s = 36 km/h) sustained for 9s
  let northM = 0;
  let last = engine.onLocationFix({
    latitude: BASE_LAT,
    longitude: BASE_LON,
    accuracyM: 8,
    speedMps: 10,
    timestampMs: t0,
  });
  assert.equal(last.vehicleSuppressed, false);

  for (let s = 3; s <= 9; s += 3) {
    northM += 30;
    last = engine.onLocationFix({
      latitude: offsetLatMeters(BASE_LAT, northM),
      longitude: BASE_LON,
      accuracyM: 8,
      speedMps: 10,
      timestampMs: t0 + s * 1000,
    });
  }
  assert.equal(last.vehicleSuppressed, true);
  assert.equal(last.motionMode, 'vehicle_suppressed');

  // Hardware bump deltas during vehicle mode are suppressed
  const filtered = engine.onHardwareStepDelta(12, t0 + 10_000);
  assert.equal(filtered.acceptedDelta, 0);
  assert.equal(filtered.suppressedDelta, 12);

  // Slow down <= 2.5 m/s sustained for >= 6s -> recovers
  for (let s = 12; s <= 24; s += 3) {
    northM += 1.5;
    last = engine.onLocationFix({
      latitude: offsetLatMeters(BASE_LAT, northM),
      longitude: BASE_LON,
      accuracyM: 8,
      speedMps: 0.5,
      timestampMs: t0 + s * 1000,
    });
  }
  assert.equal(last.vehicleSuppressed, false);
  const afterRecover = engine.onHardwareStepDelta(5, t0 + 25_000);
  assert.equal(afterRecover.acceptedDelta, 5);
});

test('LocationStepFusionEngine calibrates stride from outdoor walking and compensates missed steps', () => {
  const engine = new LocationStepFusionEngine({ heightCm: 170 }); // default ~0.706m
  const defaultStride = estimateDefaultStrideM(170);
  const t0 = 3_000_000;

  // Walk with stride ~0.85m (10m+ over 12 hardware steps)
  let northM = 0;
  engine.onLocationFix({
    latitude: BASE_LAT,
    longitude: BASE_LON,
    accuracyM: 5,
    speedMps: 1.4,
    timestampMs: t0,
  });

  let updated = false;
  let newStride = defaultStride;
  for (let s = 2; s <= 12; s += 2) {
    northM += 2.8;
    engine.onHardwareStepDelta(3, t0 + s * 1000);
    const fb = engine.onLocationFix({
      latitude: offsetLatMeters(BASE_LAT, northM),
      longitude: BASE_LON,
      accuracyM: 5,
      speedMps: 1.4,
      timestampMs: t0 + s * 1000,
    });
    if (fb.strideUpdated) {
      updated = true;
      newStride = fb.calibratedStrideM;
    }
  }
  assert.equal(updated, true);
  assert.ok(newStride > defaultStride, `expected stride > ${defaultStride}, got ${newStride}`);

  // Now simulate missed steps while moving steadily outdoors with accuracy <= 12m
  const compEngine = new LocationStepFusionEngine({ heightCm: 170, initialStrideM: 0.72 });
  let compNorth = 0;
  let compensatedTotal = 0;
  for (let s = 0; s <= 16; s += 2) {
    if (s > 0) compNorth += 3.0; // ~1.5 m/s
    // Feed only 1 hardware step total so hw << expected
    if (s === 4) compEngine.onHardwareStepDelta(1, t0 + s * 1000);
    const fb = compEngine.onLocationFix({
      latitude: offsetLatMeters(BASE_LAT, compNorth),
      longitude: BASE_LON,
      accuracyM: 5,
      speedMps: 1.5,
      timestampMs: t0 + s * 1000,
    });
    compensatedTotal += fb.compensatedDelta;
  }
  assert.ok(compensatedTotal > 0 && compensatedTotal <= 40, `unexpected comp=${compensatedTotal}`);
});

test('estimateStepDistanceKm prefers calibratedStrideM and preserves fallback', () => {
  const defaultKm = estimateStepDistanceKm(1000, 170);
  const calibratedKm = estimateStepDistanceKm(1000, 170, 0.8);
  assert.equal(calibratedKm, 0.8);
  assert.notEqual(defaultKm, calibratedKm);
  // Out-of-range stride falls back safely to height-based default
  assert.equal(estimateStepDistanceKm(1000, 170, 3.5), defaultKm);
});
