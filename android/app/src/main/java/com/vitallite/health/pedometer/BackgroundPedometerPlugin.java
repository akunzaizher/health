package com.vitallite.health.pedometer;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.SystemClock;
import androidx.annotation.Nullable;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Map;

/**
 * Capacitor 原生后台计步插件（Android）：
 * - 借鉴 j4velin/Pedometer 与 NikhilKain/stride 的双监听架构：
 *   1. 前台常驻直连 Sensor.TYPE_STEP_COUNTER（不因单次快照超时而丢弃监听，只要硬件回吐即刻无损补齐离线步数）；
 *   2. 后台通过健康前台服务 + Jetpack WorkManager 15 分钟周期检查点 + AlarmManager 跨日锚定持续记录；
 * - handleOnDestroy() 仅解绑前台直连监听与前端回调，绝不停止后台服务与 WorkManager 检查点。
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

    private SensorManager directSensorManager;
    private boolean directSensorRegistered = false;

    private final StepCounterForegroundService.StepUpdateListener stepUpdateListener =
        (delta, todaySteps, dateKey, cadenceSpm, activity) -> {
            JSObject payload = new JSObject();
            payload.put("delta", delta);
            payload.put("todaySteps", todaySteps);
            payload.put("date", dateKey);
            payload.put("cadenceSpm", cadenceSpm);
            payload.put("activity", activity);
            notifyListeners("stepsUpdated", payload);
        };

    private final SensorEventListener directLiveSensorListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            if (event == null || event.values == null || event.values.length == 0) return;
            Context ctx = getContext();
            if (ctx == null) return;
            StepLedger.StepUpdateResult res = StepLedger.recordHardwareCounterFiltered(
                ctx,
                event.values[0],
                SystemClock.elapsedRealtime(),
                StepCounterForegroundService.isVehicleSuppressionActive(),
                true
            );
            StepCounterForegroundService.refreshNotificationStepsSafely(res.todaySteps);
            emitSnapshotToJs(ctx, res);
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {}
    };

    @Override
    public void load() {
        super.load();
        StepCounterForegroundService.setStepUpdateListener(stepUpdateListener);
        Context ctx = getContext();
        if (ctx != null && StepLedger.isEnabled(ctx) && StepCounterForegroundService.hasActivityPermission(ctx)) {
            StepCheckpointWorker.schedule(ctx);
            StepCounterForegroundService.scheduleAllCheckpoints(ctx);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Context ctx = getContext();
        if (ctx == null) return;
        StepCounterForegroundService.setStepUpdateListener(stepUpdateListener);
        if (!StepLedger.isEnabled(ctx) || !StepCounterForegroundService.hasActivityPermission(ctx)) {
            return;
        }
        // 回到前台窗口是 Android 12-16 绝对允许拉起健康前台服务的时机：若后台曾被杀立即自恢复
        if (!StepCounterForegroundService.isRunning()) {
            StepCounterForegroundService.startServiceSafely(
                ctx,
                StepCounterForegroundService.ACTION_START
            );
        }
        StepCheckpointWorker.schedule(ctx);
        StepCounterForegroundService.scheduleAllCheckpoints(ctx);
        attachDirectLiveSensor(ctx);
        StepCounterForegroundService.captureHardwareSnapshot(
            ctx,
            true,
            res -> emitSnapshotToJs(ctx, res)
        );
    }

    @Override
    protected void handleOnPause() {
        detachDirectLiveSensor();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        // 仅解绑前台直连与前端桥接回调，保持 Android 硬件后台计步服务与 WorkManager 检查点继续运行
        detachDirectLiveSensor();
        StepCounterForegroundService.setStepUpdateListener(null);
        super.handleOnDestroy();
    }

    private void attachDirectLiveSensor(Context ctx) {
        if (directSensorRegistered || !StepCounterForegroundService.hasActivityPermission(ctx)) {
            return;
        }
        try {
            if (directSensorManager == null) {
                directSensorManager =
                    (SensorManager) ctx.getApplicationContext().getSystemService(Context.SENSOR_SERVICE);
            }
            if (directSensorManager == null) return;
            Sensor counter = directSensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (counter == null) return;
            boolean ok = directSensorManager.registerListener(
                directLiveSensorListener,
                counter,
                SensorManager.SENSOR_DELAY_UI,
                0
            );
            if (ok) {
                directSensorRegistered = true;
                directSensorManager.flush(directLiveSensorListener);
            }
        } catch (Exception ignored) {
            directSensorRegistered = false;
        }
    }

    private void detachDirectLiveSensor() {
        if (!directSensorRegistered || directSensorManager == null) return;
        try {
            directSensorManager.unregisterListener(directLiveSensorListener);
        } catch (Exception ignored) {
            // ignore
        }
        directSensorRegistered = false;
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
        detachDirectLiveSensor();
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
        // 若用户未关闭实时计步但后台服务曾被系统回收，顺带自动拉起服务、续约 WorkManager 并确保直连监听在线
        if (StepLedger.isEnabled(ctx)) {
            if (!StepCounterForegroundService.isRunning()) {
                StepCounterForegroundService.startServiceSafely(
                    ctx,
                    StepCounterForegroundService.ACTION_START
                );
            }
            StepCheckpointWorker.schedule(ctx);
            StepCounterForegroundService.scheduleAllCheckpoints(ctx);
            attachDirectLiveSensor(ctx);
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

    @PluginMethod
    public void addCompensatedSteps(PluginCall call) {
        Context ctx = getContext();
        int delta = Math.max(0, call.getInt("delta", 0));
        StepLedger.StepUpdateResult res = StepLedger.addCompensatedSteps(ctx, delta);
        StepCounterForegroundService.refreshNotificationStepsSafely(res.todaySteps);
        call.resolve(buildSyncPayload(ctx, resolveActivityPermissionString()));
    }

    private void startServiceAndSync(PluginCall call) {
        Context ctx = getContext();
        StepCounterForegroundService.startServiceSafely(
            ctx,
            StepCounterForegroundService.ACTION_START
        );
        StepCheckpointWorker.schedule(ctx);
        StepCounterForegroundService.scheduleAllCheckpoints(ctx);
        attachDirectLiveSensor(ctx);
        queryHardwareCounterOnce(ctx, () -> call.resolve(buildSyncPayload(ctx, "granted")));
    }

    /**
     * 触发一次全新硬件 TYPE_STEP_COUNTER 即时快照读取，同时依托前台常驻直连监听兜底慢响应传感器芯片。
     */
    private void queryHardwareCounterOnce(Context ctx, Runnable onComplete) {
        StepCounterForegroundService.captureHardwareSnapshot(
            ctx,
            true,
            res -> onComplete.run()
        );
    }

    private void emitSnapshotToJs(Context ctx, @Nullable StepLedger.StepUpdateResult res) {
        JSObject dailyObj = new JSObject();
        Map<String, Integer> dailyMap = StepLedger.getDailySteps(ctx);
        for (Map.Entry<String, Integer> e : dailyMap.entrySet()) {
            dailyObj.put(e.getKey(), e.getValue());
        }
        JSObject payload = new JSObject();
        payload.put("delta", res != null ? res.delta : 0);
        payload.put("todaySteps", StepLedger.getTodaySteps(ctx));
        payload.put("date", StepLedger.getTodayDateKey());
        payload.put("dailySteps", dailyObj);
        payload.put("cadenceSpm", 0);
        payload.put("activity", "idle");
        notifyListeners("stepsUpdated", payload);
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
