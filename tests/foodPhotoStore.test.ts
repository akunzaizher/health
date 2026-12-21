import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOD_PHOTO_TTL_MS,
  clearAllFoodPhotos,
  deleteFoodPhotoRecord,
  formatPhotoRemainingLabel,
  getFoodPhotoDataUrl,
  getFoodPhotoPreview,
  listActiveFoodPhotos,
  purgeExpiredFoodPhotos,
  resetMemoryFoodPhotoStoreForTests,
  saveFoodPhotoRecord,
  updateFoodPhotoRecord,
} from '../src/services/foodPhotoStore';

const SAMPLE_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('saveFoodPhotoRecord persists 24h TTL metadata and lists active records newest-first', async () => {
  resetMemoryFoodPhotoStoreForTests();
  const baseMs = 1_760_000_000_000;

  const first = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs,
    meta: {
      date: '2026-12-21',
      time: '08:10',
      mealType: 'breakfast',
      scanMode: 'fresh_food',
    },
  });
  const second = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs + 5_000,
    meta: {
      date: '2026-12-21',
      time: '12:20',
      mealType: 'lunch',
      scanMode: 'auto',
    },
  });

  assert.equal(first.expiresAtMs, baseMs + FOOD_PHOTO_TTL_MS);
  assert.equal(second.expiresAtMs, baseMs + 5_000 + FOOD_PHOTO_TTL_MS);

  const list = await listActiveFoodPhotos(baseMs + 10_000);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, second.id);
  assert.equal(list[1].id, first.id);
  assert.equal(list[0].previewUrl, SAMPLE_DATA_URL);
});

test('purgeExpiredFoodPhotos removes photos at or past 24h while keeping fresh ones', async () => {
  resetMemoryFoodPhotoStoreForTests();
  const baseMs = 1_760_000_000_000;

  const oldPhoto = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs,
    meta: {
      date: '2026-12-20',
      time: '09:00',
      mealType: 'breakfast',
      scanMode: 'auto',
    },
  });
  const freshPhoto = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs + 2 * 3600_000,
    meta: {
      date: '2026-12-20',
      time: '11:00',
      mealType: 'lunch',
      scanMode: 'fresh_food',
    },
  });

  const purgedCount = await purgeExpiredFoodPhotos(baseMs + FOOD_PHOTO_TTL_MS);
  assert.equal(purgedCount, 1);

  assert.equal(await getFoodPhotoPreview(oldPhoto.id, baseMs + FOOD_PHOTO_TTL_MS), null);
  const alive = await listActiveFoodPhotos(baseMs + FOOD_PHOTO_TTL_MS);
  assert.equal(alive.length, 1);
  assert.equal(alive[0].id, freshPhoto.id);
});

test('updateFoodPhotoRecord enriches metadata and links foodLogId without altering TTL', async () => {
  resetMemoryFoodPhotoStoreForTests();
  const baseMs = 1_760_000_000_000;

  const saved = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs,
    meta: {
      date: '2026-12-21',
      time: '18:30',
      mealType: 'dinner',
      scanMode: 'fresh_food',
    },
  });

  const updated = await updateFoodPhotoRecord(saved.id, {
    foodLogId: 'food-123',
    recognizedName: '鸡胸肉沙拉',
    grams: 260,
    calories: 312,
    expiresAtMs: baseMs + 999, // must remain locked to original 24h TTL
  });

  assert.ok(updated);
  assert.equal(updated.foodLogId, 'food-123');
  assert.equal(updated.recognizedName, '鸡胸肉沙拉');
  assert.equal(updated.grams, 260);
  assert.equal(updated.calories, 312);
  assert.equal(updated.createdAtMs, baseMs);
  assert.equal(updated.expiresAtMs, baseMs + FOOD_PHOTO_TTL_MS);

  const dataUrl = await getFoodPhotoDataUrl(saved.id, baseMs + 1000);
  assert.equal(dataUrl, SAMPLE_DATA_URL);
});

test('deleteFoodPhotoRecord and clearAllFoodPhotos delete entries cleanly', async () => {
  resetMemoryFoodPhotoStoreForTests();
  const baseMs = 1_760_000_000_000;

  const p1 = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs,
    meta: { date: '2026-12-21', time: '08:00', mealType: 'breakfast', scanMode: 'auto' },
  });
  const p2 = await saveFoodPhotoRecord({
    dataUrl: SAMPLE_DATA_URL,
    nowMs: baseMs + 1000,
    meta: { date: '2026-12-21', time: '12:00', mealType: 'lunch', scanMode: 'auto' },
  });

  await deleteFoodPhotoRecord(p1.id);
  const afterOne = await listActiveFoodPhotos(baseMs + 2000);
  assert.equal(afterOne.length, 1);
  assert.equal(afterOne[0].id, p2.id);

  await clearAllFoodPhotos();
  const afterClear = await listActiveFoodPhotos(baseMs + 2000);
  assert.equal(afterClear.length, 0);
});

test('formatPhotoRemainingLabel formats hours and minutes across boundary values', () => {
  const now = 1_000_000;
  assert.equal(formatPhotoRemainingLabel(now + 24 * 3600_000, now), '24h');
  assert.equal(formatPhotoRemainingLabel(now + 2 * 3600_000, now), '2h');
  assert.equal(formatPhotoRemainingLabel(now + 45 * 60_000, now), '45m');
  assert.equal(formatPhotoRemainingLabel(now + 10_000, now), '1m');
  assert.equal(formatPhotoRemainingLabel(now, now), '1m');
});
