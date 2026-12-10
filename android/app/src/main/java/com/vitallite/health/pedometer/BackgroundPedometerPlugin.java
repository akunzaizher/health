package com.vitallite.health.pedometer;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;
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
 * - 通过 Sensor.TYPE_STEP_COUNTER 硬件协处理器 + 健康前台服务 + 非 FGS 定时硬件快照实现退到后台/关闭应用持续计步；
 * - handleOnResume() 与 start()/sync() 均会触发一次全新硬件传感器即时快照读取并推送最新按日步数，
 *   同时在允许窗口自动恢复可能被厂商省电策略回收的前台服务；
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

    @Override
    public void load() {
        super.load();
        StepCounterForegroundService.setStepUpdateListener(stepUpdateListener);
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
        StepCounterForegroundService.scheduleAllCheckpoints(ctx);
        StepCounterForegroundService.captureHardwareSnapshot(
            ctx,
            true,
            res -> emitSnapshotToJs(ctx, res)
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
        // 若用户未关闭实时计步但后台服务曾被系统回收，顺带自动拉起服务并续约检查点
        if (StepLedger.isEnabled(ctx)) {
            if (!StepCounterForegroundService.isRunning()) {
                StepCounterForegroundService.startServiceSafely(
                    ctx,
                    StepCounterForegroundService.ACTION_START
                );
            }
            StepCounterForegroundService.scheduleAllCheckpoints(ctx);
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
        StepCounterForegroundService.scheduleAllCheckpoints(ctx);
        queryHardwareCounterOnce(ctx, () -> call.resolve(buildSyncPayload(ctx, "granted")));
    }

    /**
     * 触发一次全新硬件 TYPE_STEP_COUNTER 即时快照读取，不依赖固定延时盲等也不受服务监听停滞影响，
     * 确保后台/关闭期间硬件芯片累计的步数立刻落盘并返回。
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
