package com.vitallite.health.pedometer;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Capacitor 原生后台计步插件（Android）：
 * - 通过 Sensor.TYPE_STEP_COUNTER 硬件协处理器 + 健康前台服务实现退到后台/关闭应用持续计步；
 * - 即使后台服务在极端省电模式下被系统回收，重开应用调用 start()/sync() 也会主动触发一次硬件传感器快照读取，
 *   立即补齐离线/关闭期间走出的全部步数；
 * - handleOnDestroy() 仅解绑前端事件监听，绝不停止后台计步服务；仅用户主动调用 stop() 时才停用。
 */
@CapacitorPlugin(
    name = "BackgroundPedometer",
    permissions = {
        @Permission(
            alias = "activity",
            strings = { Manifest.permission.ACTIVITY_RECOGNITION }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class BackgroundPedometerPlugin extends Plugin {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        super.load();
        StepCounterForegroundService.setStepUpdateListener(
            (delta, todaySteps, dateKey, cadenceSpm, activity) -> {
                JSObject payload = new JSObject();
                payload.put("delta", delta);
                payload.put("todaySteps", todaySteps);
                payload.put("date", dateKey);
                payload.put("cadenceSpm", cadenceSpm);
                payload.put("activity", activity);
                notifyListeners("stepsUpdated", payload);
            }
        );
    }

    @Override
    protected void handleOnDestroy() {
        // 仅解绑前端桥接回调，保持 Android 硬件后台计步服务继续运行
        StepCounterForegroundService.setStepUpdateListener(null);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        StepLedger.setEnabled(ctx, true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PermissionState actState = getPermissionState("activity");
            if (actState != PermissionState.GRANTED) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    requestPermissionForAliases(
                        new String[] { "activity", "notifications" },
                        call,
                        "activityPermissionCallback"
                    );
                } else {
                    requestPermissionForAlias("activity", call, "activityPermissionCallback");
                }
                return;
            }
        }

        startServiceAndSync(call);
    }

    @PermissionCallback
    private void activityPermissionCallback(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PermissionState actState = getPermissionState("activity");
            if (actState != PermissionState.GRANTED) {
                call.resolve(buildSyncPayload(getContext(), "denied"));
                return;
            }
        }
        startServiceAndSync(call);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        StepLedger.setEnabled(ctx, false);
        StepCounterForegroundService.stopServiceSafely(ctx);
        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        Context ctx = getContext();
        String perm = resolveActivityPermissionString();
        if (!"granted".equals(perm)) {
            call.resolve(buildSyncPayload(ctx, perm));
            return;
        }
        // 若用户未关闭实时计步但后台服务曾被系统回收，顺带自动拉起服务
        if (StepLedger.isEnabled(ctx) && !StepCounterForegroundService.isRunning()) {
            StepCounterForegroundService.startServiceSafely(
                ctx,
                StepCounterForegroundService.ACTION_START
            );
        }
        queryHardwareCounterOnce(ctx, () -> call.resolve(buildSyncPayload(ctx, "granted")));
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildSyncPayload(getContext(), resolveActivityPermissionString()));
    }

    @PluginMethod
    public void calibrateTodaySteps(PluginCall call) {
        Context ctx = getContext();
        int targetSteps = Math.max(0, call.getInt("steps", 0));
        StepLedger.StepUpdateResult res = StepLedger.setTodaySteps(ctx, targetSteps);
        StepCounterForegroundService.refreshNotificationStepsSafely(res.todaySteps);
        call.resolve(buildSyncPayload(ctx, resolveActivityPermissionString()));
    }

    private void startServiceAndSync(PluginCall call) {
        Context ctx = getContext();
        StepCounterForegroundService.startServiceSafely(
            ctx,
            StepCounterForegroundService.ACTION_START
        );
        queryHardwareCounterOnce(ctx, () -> call.resolve(buildSyncPayload(ctx, "granted")));
    }

    /**
     * 触发一次硬件 TYPE_STEP_COUNTER 即时快照读取，确保关闭应用后硬件芯片累计的步数立刻入账。
     */
    private void queryHardwareCounterOnce(Context ctx, Runnable onComplete) {
        if (StepCounterForegroundService.isRunning()) {
            StepCounterForegroundService.flushRunningServiceSafely();
            mainHandler.postDelayed(onComplete, 250L);
            return;
        }
        SensorManager sm = (SensorManager) ctx.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) {
            onComplete.run();
            return;
        }
        Sensor counter = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) {
            onComplete.run();
            return;
        }

        AtomicBoolean done = new AtomicBoolean(false);
        SensorEventListener oneShot = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (
                    event != null &&
                    event.values != null &&
                    event.values.length > 0 &&
                    done.compareAndSet(false, true)
                ) {
                    StepLedger.recordHardwareCounter(
                        ctx,
                        event.values[0],
                        SystemClock.elapsedRealtime()
                    );
                    try {
                        sm.unregisterListener(this);
                    } catch (Exception ignored) {
                        // ignore
                    }
                    onComplete.run();
                }
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };

        try {
            boolean ok = sm.registerListener(oneShot, counter, SensorManager.SENSOR_DELAY_FASTEST);
            if (!ok) {
                onComplete.run();
                return;
            }
            sm.flush(oneShot);
        } catch (Exception ignored) {
            onComplete.run();
            return;
        }

        mainHandler.postDelayed(
            () -> {
                if (done.compareAndSet(false, true)) {
                    try {
                        sm.unregisterListener(oneShot);
                    } catch (Exception ignored) {
                        // ignore
                    }
                    onComplete.run();
                }
            },
            900L
        );
    }

    private String resolveActivityPermissionString() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "granted";
        PermissionState state = getPermissionState("activity");
        if (state == PermissionState.GRANTED) return "granted";
        if (state == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    private JSObject buildSyncPayload(Context ctx, String permissionState) {
        SensorManager sm = (SensorManager) ctx.getSystemService(Context.SENSOR_SERVICE);
        boolean hasHardwareCounter =
            sm != null &&
            (sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null ||
                sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null);

        JSObject dailyObj = new JSObject();
        Map<String, Integer> dailyMap = StepLedger.getDailySteps(ctx);
        for (Map.Entry<String, Integer> e : dailyMap.entrySet()) {
            dailyObj.put(e.getKey(), e.getValue());
        }

        JSObject res = new JSObject();
        res.put("todaySteps", StepLedger.getTodaySteps(ctx));
        res.put("dailySteps", dailyObj);
        res.put("isRunning", StepLedger.isEnabled(ctx) && (StepCounterForegroundService.isRunning() || hasHardwareCounter));
        res.put("hardwareSupported", hasHardwareCounter);
        res.put("permissionState", permissionState);
        res.put("sensorMode", "android_step_counter");
        return res;
    }
}
