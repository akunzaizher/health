package com.vitallite.health.pedometer;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/**
 * 线程安全的本地硬件计步账本（SharedPreferences 持久化）：
 * - 严格基于 BOOT_COUNT / elapsedRealtime 判定真实重启，彻底杜绝传感器乱序/回退抖动把开机累计总步数误灌进今日；
 * - 严格校对 KEY_LAST_DATE 与 KEY_LAST_WALL_MS，防止跨日停服或多日离线后将历史步数整包计入今日；
 * - 内置人类生理步频上限护栏（<= 4.2 步/秒 + 批处理缓冲），防范任意异常跳变；
 * - 支持主动校准今日步数并保持硬件基线锚定，滚动保留最近 14 天按日步数。
 */
public final class StepLedger {

    private static final String PREFS_NAME = "vitallite_native_pedometer_prefs";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_HAS_BASELINE = "has_baseline";
    private static final String KEY_LAST_RAW = "last_raw_counter";
    private static final String KEY_LAST_BOOT_ELAPSED = "last_boot_elapsed_ms";
    private static final String KEY_LAST_WALL_MS = "last_wall_time_ms";
    private static final String KEY_LAST_BOOT_COUNT = "last_boot_count";
    private static final String KEY_LAST_DATE = "last_date_key";
    private static final String KEY_DAILY_JSON = "daily_totals_json";

    private static final int MAX_RETAINED_DAYS = 14;
    private static final int MAX_SINGLE_DELTA = 35_000;
    private static final int MAX_DAILY_STEPS = 200_000;
    private static final double MAX_STEPS_PER_SECOND = 4.2;
    private static final int BURST_ALLOWANCE_STEPS = 120;
    private static final long NEAR_MIDNIGHT_WINDOW_MS = 30L * 60_000L; // 昨日 23:30 后
    private static final long LATE_NIGHT_WINDOW_MS = 2L * 3600_000L; // 昨日 22:00 后
    private static final long EVENING_WINDOW_MS = 6L * 3600_000L; // 昨日 18:00 后
    private static final long YESTERDAY_SLEEP_BEFORE_MIDNIGHT_MS = 90L * 60_000L; // 昨日 22:30
    private static final long TODAY_WAKE_AFTER_MIDNIGHT_MS = 6L * 3600_000L + 30L * 60_000L; // 今日 06:30
    private static final long OVERNIGHT_DIRECT_MAX_STEPS = 4_000L;
    private static final long OVERNIGHT_EXTENDED_MAX_STEPS = 12_000L;
    private static final long EVENING_SPLIT_MAX_STEPS = 8_000L;
    private static final long EXTENDED_DAYTIME_MIN_MS = 4L * 3600_000L;

    public static final class StepUpdateResult {
        public final int delta;
        public final int todaySteps;
        public final String dateKey;

        public StepUpdateResult(int delta, int todaySteps, String dateKey) {
            this.delta = delta;
            this.todaySteps = todaySteps;
            this.dateKey = dateKey;
        }
    }

    private StepLedger() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized String getTodayDateKey() {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return fmt.format(new Date());
    }

    private static int readSystemBootCount(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return -1;
        try {
            return Settings.Global.getInt(
                context.getApplicationContext().getContentResolver(),
                Settings.Global.BOOT_COUNT,
                -1
            );
        } catch (Exception ignored) {
            return -1;
        }
    }

    private static long getStartOfTodayMidnightMs(long nowWallMs) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowWallMs);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    private static int daysBetweenDateKeys(String olderKey, String newerKey) {
        if (olderKey == null || olderKey.isEmpty() || olderKey.equals(newerKey)) return 0;
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date d1 = fmt.parse(olderKey);
            Date d2 = fmt.parse(newerKey);
            if (d1 == null || d2 == null) return 0;
            long diffMs = d2.getTime() - d1.getTime();
            return (int) Math.round((double) diffMs / 86_400_000.0);
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static long maxPlausibleDelta(long elapsedMs) {
        long safeSec = Math.max(0L, elapsedMs / 1000L);
        long computed = (long) Math.ceil(safeSec * MAX_STEPS_PER_SECOND) + BURST_ALLOWANCE_STEPS;
        return Math.min(MAX_SINGLE_DELTA, Math.max(BURST_ALLOWANCE_STEPS, computed));
    }

    public static synchronized boolean isEnabled(Context context) {
        return true;
    }

    public static synchronized void setEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean(KEY_ENABLED, true).apply();
    }

    public static synchronized StepUpdateResult recordHardwareCounter(
        Context context,
        float rawCounter,
        long elapsedRealtimeMs
    ) {
        return recordHardwareCounterInternal(context, rawCounter, elapsedRealtimeMs, false, false);
    }

    /**
     * 同步落盘版硬件步数记录（使用 commit()）：
     * 用于广播接收器、跨日锚定、退后台/划卡清理前与即时快照同步，防止进程被强杀前异步 apply() 丢数据。
     */
    public static synchronized StepUpdateResult recordHardwareCounterDurable(
        Context context,
        float rawCounter,
        long elapsedRealtimeMs
    ) {
        return recordHardwareCounterInternal(context, rawCounter, elapsedRealtimeMs, false, true);
    }

    /**
     * 支持乘车/高速抑制过滤的硬件计步记录：
     * - suppressIncrement=true 时仍推进传感器基线，但跳过今日累加，防止乘车颠簸误计并在下车后回吐。
     */
    public static synchronized StepUpdateResult recordHardwareCounterFiltered(
        Context context,
        float rawCounter,
        long elapsedRealtimeMs,
        boolean suppressIncrement,
        boolean commitSync
    ) {
        return recordHardwareCounterInternal(
            context,
            rawCounter,
            elapsedRealtimeMs,
            suppressIncrement,
            commitSync
        );
    }

    private static StepUpdateResult recordHardwareCounterInternal(
        Context context,
        float rawCounter,
        long elapsedRealtimeMs,
        boolean suppressIncrement,
        boolean commitSync
    ) {
        long safeRaw = Math.max(0L, Math.round((double) rawCounter));
        long safeBoot = Math.max(0L, elapsedRealtimeMs);
        long nowWallMs = System.currentTimeMillis();
        String todayKey = getTodayDateKey();
        int bootCount = readSystemBootCount(context);

        SharedPreferences sp = prefs(context);
        Map<String, Integer> dailyMap = loadDailyMap(sp);
        boolean hasBaseline = sp.getBoolean(KEY_HAS_BASELINE, false);

        int todayDelta = 0;
        long nextLastRaw = safeRaw;
        long nextLastBoot = safeBoot;
        long nextLastWallMs = nowWallMs;

        if (!hasBaseline) {
            if (!dailyMap.containsKey(todayKey)) {
                dailyMap.put(todayKey, 0);
            }
        } else {
            long lastRaw = sp.getLong(KEY_LAST_RAW, safeRaw);
            long lastBoot = sp.getLong(KEY_LAST_BOOT_ELAPSED, safeBoot);
            long lastWallMs = sp.getLong(KEY_LAST_WALL_MS, 0L);
            int lastBootCount = sp.getInt(KEY_LAST_BOOT_COUNT, -1);
            String lastDate = sp.getString(KEY_LAST_DATE, todayKey);

            // 仅当系统 BOOT_COUNT 变化或 elapsedRealtime 真实倒退才判定为手机重启，
            // 绝不因传感器乱序回调导致 safeRaw < lastRaw 就把开机累计总步数整包灌进今日！
            boolean bootCountChanged =
                bootCount >= 0 && lastBootCount >= 0 && bootCount != lastBootCount;
            boolean uptimeReset = safeBoot < (lastBoot - 5000L);
            boolean deviceRebooted = bootCountChanged || uptimeReset;

            long todayStartMs = getStartOfTodayMidnightMs(nowWallMs);
            long msSinceMidnight = Math.max(0L, nowWallMs - todayStartMs);
            int dayDiff = daysBetweenDateKeys(lastDate, todayKey);

            if (suppressIncrement) {
                // 乘车/高速抑制期间：仅推进硬件基线，绝不将颠簸脉冲计入今日
                todayDelta = 0;
            } else if (deviceRebooted) {
                long bootWallMs = nowWallMs - safeBoot;
                // 仅当本次开机发生在今日零点之后，才把开机后累计的 safeRaw 计入今日（受生理上限保护）
                if (bootWallMs >= todayStartMs - 60_000L) {
                    long cap = maxPlausibleDelta(Math.max(safeBoot, msSinceMidnight));
                    todayDelta = (int) Math.min(safeRaw, cap);
                    int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
                    dailyMap.put(todayKey, Math.min(MAX_DAILY_STEPS, prevToday + todayDelta));
                } else {
                    // 手机在前一天或更早重启且期间未同步：重新锚定基线，不将跨多日开机累计灌入今日
                    if (!dailyMap.containsKey(todayKey)) {
                        dailyMap.put(todayKey, 0);
                    }
                }
            } else if (safeRaw < lastRaw) {
                // 未发生系统重启但读数回退：
                boolean halResetToZero =
                    safeRaw <= 300L && lastRaw >= 1000L && safeRaw * 4L < lastRaw;
                if (halResetToZero) {
                    // 极少数传感器 HAL 崩溃归零：以新值重锚，避免下次大跳变
                    nextLastRaw = safeRaw;
                } else {
                    // 并发监听乱序或 Sensor Hub 抖动：保持高水位单调不降，彻底杜绝假重启暴涨
                    nextLastRaw = lastRaw;
                    nextLastBoot = Math.max(lastBoot, safeBoot);
                    nextLastWallMs = Math.max(lastWallMs, nowWallMs);
                }
            } else if (safeRaw > lastRaw) {
                long rawDelta = safeRaw - lastRaw;
                if (dayDiff == 0) {
                    long elapsedWallMs =
                        lastWallMs > 0L
                            ? Math.max(0L, nowWallMs - lastWallMs)
                            : Math.max(0L, safeBoot - lastBoot);
                    long cap = maxPlausibleDelta(elapsedWallMs);
                    todayDelta = (int) Math.min(rawDelta, cap);
                    int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
                    dailyMap.put(todayKey, Math.min(MAX_DAILY_STEPS, prevToday + todayDelta));
                } else if (dayDiff == 1) {
                    // 跨过单个午夜：
                    // - 若昨夜 23:30 后已锚定（如 23:55 预锚定闹钟），今日离线走出的全部合理步数均归入今日（不受 4000 上限截断）；
                    // - 若昨夜 22:00~23:30 锚定，白天累积 4h+ 允许高达 12,000 步直入今日，凌晨短时段仍严守 4,000 步防污染；
                    // - 超出今日生理上限的余量按午夜前时长安全补回昨日。
                    long msBeforeMidnight =
                        (lastWallMs > 0L && lastWallMs < todayStartMs)
                            ? (todayStartMs - lastWallMs)
                            : Long.MAX_VALUE;
                    boolean anchoredNearMidnight = msBeforeMidnight <= NEAR_MIDNIGHT_WINDOW_MS;
                    boolean anchoredLateLastNight = msBeforeMidnight <= LATE_NIGHT_WINDOW_MS;
                    long directCapSteps =
                        anchoredNearMidnight
                            ? MAX_SINGLE_DELTA
                            : (msSinceMidnight >= EXTENDED_DAYTIME_MIN_MS
                                ? OVERNIGHT_EXTENDED_MAX_STEPS
                                : OVERNIGHT_DIRECT_MAX_STEPS);

                    if (anchoredLateLastNight && rawDelta <= directCapSteps) {
                        long cap = maxPlausibleDelta(msSinceMidnight);
                        todayDelta = (int) Math.min(rawDelta, cap);
                        int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
                        dailyMap.put(todayKey, Math.min(MAX_DAILY_STEPS, prevToday + todayDelta));

                        long remainder = rawDelta - todayDelta;
                        if (
                            remainder > 0L &&
                            lastDate != null &&
                            !lastDate.isEmpty() &&
                            msBeforeMidnight < Long.MAX_VALUE
                        ) {
                            long histCap = maxPlausibleDelta(msBeforeMidnight);
                            int histAdd = (int) Math.min(remainder, histCap);
                            if (histAdd > 0) {
                                int prevLast = dailyMap.containsKey(lastDate) ? dailyMap.get(lastDate) : 0;
                                dailyMap.put(lastDate, Math.min(MAX_DAILY_STEPS, prevLast + histAdd));
                            }
                        }
                    } else {
                        // 极端 ROM 整夜冻结了全部后台检查点且上次同步在昨日傍晚（18:00~22:00）：
                        // 若今日已进入日间活动时段且增量温和（<= 8,000），按昨日晚间活跃时长与今日清醒活跃时长加权分摊，
                        // 避免完全退出后台跨夜后今日步数被全额误归昨日而显示 0。
                        boolean anchoredEvening = msBeforeMidnight <= EVENING_WINDOW_MS;
                        long activeYesterdayMs =
                            (lastWallMs > 0L && lastWallMs < todayStartMs)
                                ? Math.max(
                                    0L,
                                    (todayStartMs - YESTERDAY_SLEEP_BEFORE_MIDNIGHT_MS) - lastWallMs
                                )
                                : 0L;
                        long activeTodayMs = Math.max(
                            0L,
                            nowWallMs - (todayStartMs + TODAY_WAKE_AFTER_MIDNIGHT_MS)
                        );
                        if (
                            anchoredEvening &&
                            rawDelta <= EVENING_SPLIT_MAX_STEPS &&
                            activeTodayMs > 0L
                        ) {
                            long totalActiveMs = activeYesterdayMs + activeTodayMs;
                            long estimatedToday =
                                totalActiveMs > 0L
                                    ? Math.round(
                                        (double) rawDelta *
                                        ((double) activeTodayMs / (double) totalActiveMs)
                                    )
                                    : rawDelta;
                            long cap = maxPlausibleDelta(msSinceMidnight);
                            todayDelta = (int) Math.min(Math.max(0L, estimatedToday), cap);
                            int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
                            dailyMap.put(todayKey, Math.min(MAX_DAILY_STEPS, prevToday + todayDelta));

                            long histRemain = Math.max(0L, rawDelta - todayDelta);
                            int histAdd = (int) Math.min(histRemain, MAX_SINGLE_DELTA);
                            if (lastDate != null && !lastDate.isEmpty() && histAdd > 0) {
                                int prevLast = dailyMap.containsKey(lastDate) ? dailyMap.get(lastDate) : 0;
                                dailyMap.put(lastDate, Math.min(MAX_DAILY_STEPS, prevLast + histAdd));
                            }
                        } else {
                            // 服务早在昨日白天即被系统回收且增量过大：将历史块补回昨日，今日从新基线干净起计
                            int histAdd = (int) Math.min(rawDelta, MAX_SINGLE_DELTA);
                            if (lastDate != null && !lastDate.isEmpty() && histAdd > 0) {
                                int prevLast = dailyMap.containsKey(lastDate) ? dailyMap.get(lastDate) : 0;
                                dailyMap.put(lastDate, Math.min(MAX_DAILY_STEPS, prevLast + histAdd));
                            }
                            if (!dailyMap.containsKey(todayKey)) {
                                dailyMap.put(todayKey, 0);
                            }
                        }
                    }
                } else {
                    // 多日未打开或系统时间倒拨：重锚基线，绝不把多日历史步数灌入今日
                    if (!dailyMap.containsKey(todayKey)) {
                        dailyMap.put(todayKey, 0);
                    }
                }
            }
        }

        pruneDailyMap(dailyMap);
        int todayTotal = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;

        SharedPreferences.Editor editor = sp
            .edit()
            .putBoolean(KEY_HAS_BASELINE, true)
            .putLong(KEY_LAST_RAW, nextLastRaw)
            .putLong(KEY_LAST_BOOT_ELAPSED, nextLastBoot)
            .putLong(KEY_LAST_WALL_MS, nextLastWallMs)
            .putInt(KEY_LAST_BOOT_COUNT, bootCount)
            .putString(KEY_LAST_DATE, todayKey)
            .putString(KEY_DAILY_JSON, serializeDailyMap(dailyMap));
        if (commitSync) {
            editor.commit();
        } else {
            editor.apply();
        }

        return new StepUpdateResult(todayDelta, todayTotal, todayKey);
    }

    public static synchronized StepUpdateResult setTodaySteps(Context context, int targetSteps) {
        int safeSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, targetSteps));
        String todayKey = getTodayDateKey();
        SharedPreferences sp = prefs(context);
        Map<String, Integer> dailyMap = loadDailyMap(sp);
        dailyMap.put(todayKey, safeSteps);
        pruneDailyMap(dailyMap);

        sp
            .edit()
            .putString(KEY_LAST_DATE, todayKey)
            .putLong(KEY_LAST_WALL_MS, System.currentTimeMillis())
            .putString(KEY_DAILY_JSON, serializeDailyMap(dailyMap))
            .commit();

        return new StepUpdateResult(0, safeSteps, todayKey);
    }

    /**
     * 将户外精准定位融合计算出的漏步补正量同步写入今日账本（commit），确保重启与对账后不丢失。
     */
    public static synchronized StepUpdateResult addCompensatedSteps(Context context, int delta) {
        int safeDelta = Math.max(0, Math.min(2000, delta));
        String todayKey = getTodayDateKey();
        SharedPreferences sp = prefs(context);
        Map<String, Integer> dailyMap = loadDailyMap(sp);
        int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
        if (safeDelta <= 0) {
            return new StepUpdateResult(0, prevToday, todayKey);
        }
        int nextToday = Math.min(MAX_DAILY_STEPS, prevToday + safeDelta);
        dailyMap.put(todayKey, nextToday);
        pruneDailyMap(dailyMap);

        sp
            .edit()
            .putString(KEY_LAST_DATE, todayKey)
            .putLong(KEY_LAST_WALL_MS, System.currentTimeMillis())
            .putString(KEY_DAILY_JSON, serializeDailyMap(dailyMap))
            .commit();

        return new StepUpdateResult(safeDelta, nextToday, todayKey);
    }

    public static synchronized StepUpdateResult recordStepDetectorIncrement(
        Context context,
        int increment
    ) {
        int safeDelta = Math.max(0, Math.min(1000, increment));
        String todayKey = getTodayDateKey();
        SharedPreferences sp = prefs(context);
        Map<String, Integer> dailyMap = loadDailyMap(sp);

        int prevToday = dailyMap.containsKey(todayKey) ? dailyMap.get(todayKey) : 0;
        int nextToday = Math.min(MAX_DAILY_STEPS, prevToday + safeDelta);
        dailyMap.put(todayKey, nextToday);
        pruneDailyMap(dailyMap);

        sp
            .edit()
            .putString(KEY_LAST_DATE, todayKey)
            .putLong(KEY_LAST_WALL_MS, System.currentTimeMillis())
            .putString(KEY_DAILY_JSON, serializeDailyMap(dailyMap))
            .apply();

        return new StepUpdateResult(safeDelta, nextToday, todayKey);
    }

    public static synchronized int getTodaySteps(Context context) {
        String todayKey = getTodayDateKey();
        Map<String, Integer> map = loadDailyMap(prefs(context));
        Integer val = map.get(todayKey);
        return val != null ? val : 0;
    }

    public static synchronized Map<String, Integer> getDailySteps(Context context) {
        Map<String, Integer> map = loadDailyMap(prefs(context));
        pruneDailyMap(map);
        return map;
    }

    private static Map<String, Integer> loadDailyMap(SharedPreferences sp) {
        Map<String, Integer> result = new LinkedHashMap<>();
        String raw = sp.getString(KEY_DAILY_JSON, null);
        if (raw == null || raw.isEmpty()) return result;
        try {
            JSONObject obj = new JSONObject(raw);
            Iterator<String> it = obj.keys();
            while (it.hasNext()) {
                String key = it.next();
                int val = Math.max(0, Math.min(MAX_DAILY_STEPS, obj.optInt(key, 0)));
                result.put(key, val);
            }
        } catch (Exception ignored) {
            // 损坏账本自动忽略重建
        }
        return result;
    }

    private static void pruneDailyMap(Map<String, Integer> map) {
        if (map.size() <= MAX_RETAINED_DAYS) return;
        List<String> keys = new ArrayList<>(map.keySet());
        Collections.sort(keys);
        int removeCount = keys.size() - MAX_RETAINED_DAYS;
        for (int i = 0; i < removeCount; i++) {
            map.remove(keys.get(i));
        }
    }

    private static String serializeDailyMap(Map<String, Integer> map) {
        JSONObject obj = new JSONObject();
        for (Map.Entry<String, Integer> entry : map.entrySet()) {
            try {
                obj.put(entry.getKey(), entry.getValue());
            } catch (Exception ignored) {
                // ignore
            }
        }
        return obj.toString();
    }
}
