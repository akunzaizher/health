package com.vitallite.health.ble;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.Nullable;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 线程安全的蓝牙体脂秤后台监听配置与离线称重事件队列：
 * - 保存已绑定设备地址、名称及 AFU-B1 握手所需的用户基础参数；
 * - 应用退出或位于后台期间捕获的广播/GATT 报文连同真实时间戳落盘，回到前台时回放归档。
 */
public final class BleScaleBackgroundLedger {

    private static final String PREFS_NAME = "vitallite_native_ble_scale_prefs";
    private static final String KEY_WATCH_ENABLED = "watch_enabled";
    private static final String KEY_DEVICE_ID = "watch_device_id";
    private static final String KEY_DEVICE_NAME = "watch_device_name";
    private static final String KEY_PROFILE_AGE = "profile_age";
    private static final String KEY_PROFILE_IS_MALE = "profile_is_male";
    private static final String KEY_PROFILE_TARGET_KG = "profile_target_kg";
    private static final String KEY_PENDING_EVENTS = "pending_events_json";

    private static final int MAX_PENDING_EVENTS = 240;
    private static final long ADV_DEDUPE_WINDOW_MS = 400L;

    private static String sLastAdvSig = "";
    private static long sLastAdvMs = 0L;

    private BleScaleBackgroundLedger() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void saveWatchConfig(
        Context context,
        @Nullable String deviceId,
        @Nullable String deviceName,
        int age,
        boolean isMale,
        float targetKg
    ) {
        SharedPreferences.Editor ed = prefs(context).edit();
        ed.putBoolean(KEY_WATCH_ENABLED, true);
        if (deviceId != null && !deviceId.trim().isEmpty()) {
            ed.putString(KEY_DEVICE_ID, deviceId.trim());
        } else {
            ed.remove(KEY_DEVICE_ID);
        }
        if (deviceName != null && !deviceName.trim().isEmpty()) {
            ed.putString(KEY_DEVICE_NAME, deviceName.trim());
        } else {
            ed.remove(KEY_DEVICE_NAME);
        }
        ed.putInt(KEY_PROFILE_AGE, age > 0 ? age : 28);
        ed.putBoolean(KEY_PROFILE_IS_MALE, isMale);
        ed.putFloat(KEY_PROFILE_TARGET_KG, targetKg > 10f ? targetKg : 65f);
        ed.commit();
    }

    public static synchronized void clearWatchConfig(Context context) {
        prefs(context)
            .edit()
            .putBoolean(KEY_WATCH_ENABLED, false)
            .remove(KEY_DEVICE_ID)
            .remove(KEY_DEVICE_NAME)
            .commit();
    }

    public static synchronized boolean isWatchEnabled(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean(KEY_WATCH_ENABLED, false)) return false;
        String id = p.getString(KEY_DEVICE_ID, null);
        String name = p.getString(KEY_DEVICE_NAME, null);
        return (id != null && !id.isEmpty()) || (name != null && !name.isEmpty());
    }

    @Nullable
    public static synchronized String getWatchDeviceId(Context context) {
        return prefs(context).getString(KEY_DEVICE_ID, null);
    }

    @Nullable
    public static synchronized String getWatchDeviceName(Context context) {
        return prefs(context).getString(KEY_DEVICE_NAME, null);
    }

    public static synchronized int getProfileAge(Context context) {
        return prefs(context).getInt(KEY_PROFILE_AGE, 28);
    }

    public static synchronized boolean isProfileMale(Context context) {
        return prefs(context).getBoolean(KEY_PROFILE_IS_MALE, true);
    }

    public static synchronized float getProfileTargetKg(Context context) {
        return prefs(context).getFloat(KEY_PROFILE_TARGET_KG, 65f);
    }

    public static synchronized void appendEvent(Context context, JSONObject event) {
        try {
            String kind = event.optString("kind", "");
            long ts = event.optLong("timestampMs", System.currentTimeMillis());
            if ("adv".equals(kind)) {
                String sig =
                    event.optString("deviceId", "") +
                    "|" +
                    event.optString("serviceData", "") +
                    "|" +
                    event.optString("manufacturerData", "");
                if (sig.equals(sLastAdvSig) && ts - sLastAdvMs < ADV_DEDUPE_WINDOW_MS) {
                    return;
                }
                sLastAdvSig = sig;
                sLastAdvMs = ts;
            }

            SharedPreferences p = prefs(context);
            String raw = p.getString(KEY_PENDING_EVENTS, "[]");
            JSONArray arr;
            try {
                arr = new JSONArray(raw);
            } catch (Exception ignored) {
                arr = new JSONArray();
            }
            arr.put(event);

            if (arr.length() > MAX_PENDING_EVENTS) {
                JSONArray trimmed = new JSONArray();
                int start = arr.length() - MAX_PENDING_EVENTS;
                for (int i = start; i < arr.length(); i++) {
                    trimmed.put(arr.opt(i));
                }
                arr = trimmed;
            }
            p.edit().putString(KEY_PENDING_EVENTS, arr.toString()).commit();
        } catch (Throwable ignored) {
            // 忽略存储序列化异常
        }
    }

    public static synchronized JSONArray drainEvents(Context context) {
        SharedPreferences p = prefs(context);
        String raw = p.getString(KEY_PENDING_EVENTS, "[]");
        p.edit().remove(KEY_PENDING_EVENTS).commit();
        sLastAdvSig = "";
        sLastAdvMs = 0L;
        try {
            return new JSONArray(raw);
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }
}
