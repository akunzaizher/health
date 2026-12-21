package com.vitallite.health.pedometer;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorEventListener2;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import com.vitallite.health.MainActivity;
import com.vitallite.health.R;
import java.lang.ref.WeakReference;
import java.util.Calendar;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android 硬件计步健康前台服务（融合 j4velin/Pedometer + TodayStepCounter + NikhilKain/stride 核心机制）：
 * - 监听硬件协处理器 Sensor.TYPE_STEP_COUNTER（maxReportLatencyUs=0），并在存在 TYPE_STEP_DETECTOR 时借其触发即时 flush()；
 * - 使用矢量单色状态栏小图标 ic_stat_steps + ServiceCompat.startForeground(FOREGROUND_SERVICE_TYPE_HEALTH)，
 *   杜绝 Android 14-16 因 Adaptive Icon 引发静默 startForeground 失败；
 * - 组合四重后台保活与落盘防线：
 *   1. stopWithTask="false" + onTaskRemoved 500ms PendingIntent.getForegroundService 直拉恢复（j4velin/Pedometer）；
 *   2. ACTION_TIME_TICK 分钟级跨零点监测 + ACTION_SHUTDOWN 关机前同步落盘（TodayStepCounter + j4velin/Pedometer）；
 *   3. 每小时/零点 PendingIntent.getForegroundService 重绑刷新 + 23:55/00:00:15/2h AlarmManager 硬件快照；
 *   4. Jetpack WorkManager 15 分钟周期无 FGS 依赖硬件快照检查点（NikhilKain/stride）。
 */
public class StepCounterForegroundService extends Service implements SensorEventListener2 {

    public interface StepUpdateListener {
        void onStepsUpdated(
            int delta,
            int todaySteps,
            String dateKey,
            int cadenceSpm,
            String activity
        );
    }

    public interface HardwareSnapshotCallback {
        void onSnapshotComplete(@Nullable StepLedger.StepUpdateResult result);
    }

    public static final String ACTION_START = "com.vitallite.health.pedometer.ACTION_START";
    public static final String ACTION_STOP = "com.vitallite.health.pedometer.ACTION_STOP";
    public static final String ACTION_FLUSH = "com.vitallite.health.pedometer.ACTION_FLUSH";

    private static final String CHANNEL_ID = "vitallite_pedometer_channel";
    private static final int NOTIFICATION_ID = 4109;
    private static final int RESTART_REQ_CODE = 4110;
    private static final int MIDNIGHT_REQ_CODE = 4111;
    private static final int PRE_MIDNIGHT_REQ_CODE = 4112;
    private static final int PERIODIC_REQ_CODE = 4113;
    private static final int DIRECT_FGS_RESTART_REQ_CODE = 4114;
    private static final int HOURLY_FGS_WAKE_REQ_CODE = 4115;
    private static final long PERIODIC_CHECKPOINT_INTERVAL_MS = 2L * 3600_000L;
    private static final long SNAPSHOT_TIMEOUT_MS = 2500L;

    private static final Handler sMainHandler = new Handler(Looper.getMainLooper());
    private static volatile boolean sRunning = false;
    private static volatile boolean sVehicleSuppressed = false;
    private static volatile StepUpdateListener sListener = null;
    private static volatile WeakReference<StepCounterForegroundService> sInstance =
        new WeakReference<>(null);

    public static void setVehicleSuppressionActive(boolean suppressed) {
        sVehicleSuppressed = suppressed;
    }

    public static boolean isVehicleSuppressionActive() {
        return sVehicleSuppressed;
    }

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private boolean registered = false;
    private boolean dateReceiverRegistered = false;
    private boolean explicitlyStopped = false;
    private String lastObservedDateKey = "";
    private long lastStepEventMs = 0L;
    private long lastDetectorFlushMs = 0L;
    private long lastHardwareCallbackMs = 0L;
    private long lastNotificationUpdateMs = 0L;
    private int lastNotifiedSteps = -1;

    private final BroadcastReceiver systemEventReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String act = intent != null ? intent.getAction() : null;
            if (act == null) return;

            if (Intent.ACTION_SHUTDOWN.equals(act)) {
                // 关机前立即冲刷并同步 commit 当前开机累计步数，避免重启硬件归零丢失当日步数
                flushRunningServiceSafely();
                captureHardwareSnapshot(StepCounterForegroundService.this, true, null);
                return;
            }

            if (Intent.ACTION_TIME_TICK.equals(act)) {
                String currentDayKey = StepLedger.getTodayDateKey();
                if (!currentDayKey.equals(lastObservedDateKey)) {
                    lastObservedDateKey = currentDayKey;
                    onDayBoundaryCrossed();
                }
                return;
            }

            if (
                Intent.ACTION_DATE_CHANGED.equals(act) ||
                Intent.ACTION_TIMEZONE_CHANGED.equals(act)
            ) {
                lastObservedDateKey = StepLedger.getTodayDateKey();
                onDayBoundaryCrossed();
                return;
            }

            if (
                Intent.ACTION_SCREEN_ON.equals(act) ||
                Intent.ACTION_USER_PRESENT.equals(act)
            ) {
                flushRunningServiceSafely();
                long nowMs = SystemClock.elapsedRealtime();
                if (nowMs - lastHardwareCallbackMs > 120_000L) {
                    captureHardwareSnapshot(
                        StepCounterForegroundService.this,
                        false,
                        res -> {
                            if (res != null) {
                                updateNotificationIfNeeded(res.todaySteps);
                            }
                        }
                    );
                }
            }
        }
    };

    private void onDayBoundaryCrossed() {
        captureHardwareSnapshot(
            this,
            true,
            res -> {
                lastNotifiedSteps = -1;
                updateNotificationIfNeeded(StepLedger.getTodaySteps(this));
            }
        );
        reRegisterSensor();
        scheduleAllCheckpoints(this);
        scheduleHourlyServiceWakeup(this);
    }

    public static boolean isRunning() {
        return sRunning;
    }

    public static void flushRunningServiceSafely() {
        StepCounterForegroundService svc = sInstance.get();
        if (svc != null && svc.sensorManager != null && svc.registered) {
            try {
                svc.sensorManager.flush(svc);
            } catch (Exception ignored) {
                // ignore
            }
        }
    }

    /**
     * 触发一次全新的硬件 TYPE_STEP_COUNTER 即时快照并落盘（无需前台服务运行，亦不依赖已有监听是否被厂商冻结）：
     * - TYPE_STEP_COUNTER 注册新监听后会立即回吐当前累计开机步数，
     *   即使自上次读数以来走了 0 步（如凌晨跨零点熟睡期间）也能可靠锚定新日期基线；
     * - 同步刷新运行中前台服务的 FIFO 与通知栏，若检测到前台服务监听停滞则自动重绑。
     */
    public static void captureHardwareSnapshot(
        Context context,
        boolean durableCommit,
        @Nullable HardwareSnapshotCallback callback
    ) {
        Context appCtx = context.getApplicationContext();
        if (!hasActivityPermission(appCtx)) {
            deliverSnapshotCallback(callback, null);
            return;
        }

        if (isRunning()) {
            flushRunningServiceSafely();
        }

        SensorManager sm = (SensorManager) appCtx.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) {
            deliverSnapshotCallback(callback, null);
            return;
        }
        Sensor counter = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) {
            deliverSnapshotCallback(callback, null);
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
                    long elapsedNow = SystemClock.elapsedRealtime();
                    StepLedger.StepUpdateResult res = durableCommit
                        ? StepLedger.recordHardwareCounterDurable(appCtx, event.values[0], elapsedNow)
                        : StepLedger.recordHardwareCounter(appCtx, event.values[0], elapsedNow);
                    try {
                        sm.unregisterListener(this);
                    } catch (Exception ignored) {
                        // ignore
                    }

                    refreshNotificationStepsSafely(res.todaySteps);

                    // 若运行中的前台服务长期未收到自身回调但硬件有新增步数，自动重绑服务监听恢复实时流
                    StepCounterForegroundService svc = sInstance.get();
                    if (svc != null && res.delta > 0) {
                        if (elapsedNow - svc.lastHardwareCallbackMs > 60_000L) {
                            sMainHandler.post(svc::reRegisterSensor);
                        }
                        StepUpdateListener listener = sListener;
                        if (listener != null) {
                            listener.onStepsUpdated(res.delta, res.todaySteps, res.dateKey, 0, "walk");
                        }
                    }

                    deliverSnapshotCallback(callback, res);
                }
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };

        try {
            boolean ok = sm.registerListener(
                oneShot,
                counter,
                SensorManager.SENSOR_DELAY_FASTEST,
                0
            );
            if (!ok) {
                deliverSnapshotCallback(callback, null);
                return;
            }
            sm.flush(oneShot);
        } catch (Exception ignored) {
            deliverSnapshotCallback(callback, null);
            return;
        }

        sMainHandler.postDelayed(
            () -> {
                if (done.compareAndSet(false, true)) {
                    try {
                        sm.unregisterListener(oneShot);
                    } catch (Exception ignored) {
                        // ignore
                    }
                    deliverSnapshotCallback(callback, null);
                }
            },
            SNAPSHOT_TIMEOUT_MS
        );
    }

    private static void deliverSnapshotCallback(
        @Nullable HardwareSnapshotCallback callback,
        @Nullable StepLedger.StepUpdateResult result
    ) {
        if (callback == null) return;
        if (Looper.myLooper() == Looper.getMainLooper()) {
            callback.onSnapshotComplete(result);
        } else {
            sMainHandler.post(() -> callback.onSnapshotComplete(result));
        }
    }

    public static void refreshNotificationStepsSafely(int todaySteps) {
        StepCounterForegroundService svc = sInstance.get();
        if (svc != null) {
            if (Looper.myLooper() == Looper.getMainLooper()) {
                svc.lastNotifiedSteps = -1;
                svc.updateNotificationIfNeeded(todaySteps);
            } else {
                sMainHandler.post(() -> {
                    StepCounterForegroundService current = sInstance.get();
                    if (current != null) {
                        current.lastNotifiedSteps = -1;
                        current.updateNotificationIfNeeded(todaySteps);
                    }
                });
            }
        }
    }

    public static void setStepUpdateListener(@Nullable StepUpdateListener listener) {
        sListener = listener;
    }

    public static boolean hasActivityPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true;
        return (
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    public static boolean startServiceSafely(Context context, String action) {
        if (!StepLedger.isEnabled(context) || !hasActivityPermission(context)) {
            return false;
        }
        Intent intent = new Intent(context.getApplicationContext(), StepCounterForegroundService.class);
        intent.setAction(action);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(context.getApplicationContext(), intent);
            } else {
                context.getApplicationContext().startService(intent);
            }
            return true;
        } catch (Throwable ignored) {
            // Android 12-16 在后台可能抛出 ForegroundServiceStartNotAllowedException，交由 WorkManager + 快照检查点兜底
            return false;
        }
    }

    public static void stopServiceSafely(Context context) {
        try {
            Intent intent = new Intent(context.getApplicationContext(), StepCounterForegroundService.class);
            context.getApplicationContext().stopService(intent);
        } catch (Exception ignored) {
            // ignore
        }
        sRunning = false;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            stepCounterSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
        }
        lastObservedDateKey = StepLedger.getTodayDateKey();
        createNotificationChannel();
        sInstance = new WeakReference<>(this);
        registerSystemEventReceiver();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action) || !StepLedger.isEnabled(this)) {
            explicitlyStopped = true;
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!hasActivityPermission(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!promoteToForeground()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        explicitlyStopped = false;
        sRunning = true;
        lastObservedDateKey = StepLedger.getTodayDateKey();
        // 每次 onStartCommand（含每小时唤醒）主动重绑硬件监听，强制触发一次最新读数并唤醒被省电策略休眠的监听
        reRegisterSensor();
        if (ACTION_FLUSH.equals(action)) {
            flushRunningServiceSafely();
            captureHardwareSnapshot(
                this,
                true,
                res -> updateNotificationIfNeeded(StepLedger.getTodaySteps(this))
            );
        }
        scheduleAllCheckpoints(this);
        scheduleHourlyServiceWakeup(this);
        StepCheckpointWorker.schedule(this);
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // 划掉后台卡片前立即同步落盘当前步数，并同时启用 Direct FGS 500ms 自拉（j4velin）+ 广播快照 + WorkManager
        if (StepLedger.isEnabled(this) && hasActivityPermission(this)) {
            flushRunningServiceSafely();
            captureHardwareSnapshot(this, true, null);
            StepCheckpointWorker.schedule(this);
            scheduleAllCheckpoints(this);
            scheduleDirectForegroundRestart(this, 500L);
            scheduleRestartAlarm(this, 1500L);
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        flushRunningServiceSafely();
        unregisterSystemEventReceiver();
        unregisterSensor();
        sInstance = new WeakReference<>(null);
        sRunning = false;
        if (!explicitlyStopped && StepLedger.isEnabled(this) && hasActivityPermission(this)) {
            StepCheckpointWorker.schedule(this);
            scheduleAllCheckpoints(this);
        }
    }

    private void registerSystemEventReceiver() {
        if (dateReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_DATE_CHANGED);
            filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
            filter.addAction(Intent.ACTION_TIME_TICK);
            filter.addAction(Intent.ACTION_SHUTDOWN);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(systemEventReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(systemEventReceiver, filter);
            }
            dateReceiverRegistered = true;
        } catch (Exception ignored) {
            dateReceiverRegistered = false;
        }
    }

    private void unregisterSystemEventReceiver() {
        if (!dateReceiverRegistered) return;
        try {
            unregisterReceiver(systemEventReceiver);
        } catch (Exception ignored) {
            // ignore
        }
        dateReceiverRegistered = false;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.sensor == null || event.values == null || event.values.length == 0) {
            return;
        }

        long nowMs = SystemClock.elapsedRealtime();
        StepLedger.StepUpdateResult res = null;
        if (event.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
            res = StepLedger.recordHardwareCounterFiltered(
                this,
                event.values[0],
                nowMs,
                sVehicleSuppressed,
                false
            );
        } else if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            if (stepCounterSensor != null) {
                // 存在硬件 TYPE_STEP_COUNTER 时，仅借 TYPE_STEP_DETECTOR 立即冲刷硬件 FIFO 实现毫秒级实时回传，绝不重复叠加
                if (nowMs - lastDetectorFlushMs >= 1800L) {
                    lastDetectorFlushMs = nowMs;
                    flushRunningServiceSafely();
                }
                return;
            }
            if (sVehicleSuppressed) {
                return;
            }
            res = StepLedger.recordStepDetectorIncrement(this, 1);
        }

        if (res == null) return;

        lastObservedDateKey = res.dateKey;
        lastHardwareCallbackMs = nowMs;
        int cadenceSpm = 0;
        String activity = "idle";
        if (res.delta > 0) {
            if (lastStepEventMs > 0L && nowMs > lastStepEventMs) {
                long elapsedMs = nowMs - lastStepEventMs;
                if (elapsedMs >= 200L && elapsedMs <= 15_000L) {
                    cadenceSpm = Math.min(240, Math.round((res.delta * 60_000f) / elapsedMs));
                }
            }
            lastStepEventMs = nowMs;
            activity = classifyActivity(cadenceSpm);
        }
        updateNotificationIfNeeded(res.todaySteps);

        StepUpdateListener listener = sListener;
        if (listener != null) {
            listener.onStepsUpdated(res.delta, res.todaySteps, res.dateKey, cadenceSpm, activity);
        }
    }

    @Override
    public void onFlushCompleted(Sensor sensor) {
        updateNotificationIfNeeded(StepLedger.getTodaySteps(this));
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // 无需处理精度回调
    }

    private void ensureSensorRegistered() {
        if (registered || sensorManager == null) return;
        boolean ok = false;
        try {
            if (stepCounterSensor != null) {
                // 显式指定 maxReportLatencyUs = 0，降低硬件 FIFO 批处理延迟
                ok = sensorManager.registerListener(
                    this,
                    stepCounterSensor,
                    SensorManager.SENSOR_DELAY_UI,
                    0
                );
                if (ok && stepDetectorSensor != null) {
                    sensorManager.registerListener(
                        this,
                        stepDetectorSensor,
                        SensorManager.SENSOR_DELAY_UI,
                        0
                    );
                }
            } else if (stepDetectorSensor != null) {
                ok = sensorManager.registerListener(
                    this,
                    stepDetectorSensor,
                    SensorManager.SENSOR_DELAY_UI,
                    0
                );
            }
        } catch (Exception ignored) {
            ok = false;
        }
        registered = ok;
        if (registered) {
            lastHardwareCallbackMs = SystemClock.elapsedRealtime();
        }
    }

    private void reRegisterSensor() {
        unregisterSensor();
        ensureSensorRegistered();
    }

    private void unregisterSensor() {
        if (sensorManager != null && registered) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception ignored) {
                // ignore
            }
        }
        registered = false;
    }

    private boolean promoteToForeground() {
        int todaySteps = StepLedger.getTodaySteps(this);
        Notification notification = buildNotification(todaySteps);
        try {
            int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
                : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
            lastNotifiedSteps = todaySteps;
            lastNotificationUpdateMs = SystemClock.elapsedRealtime();
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    private void updateNotificationIfNeeded(int todaySteps) {
        long now = SystemClock.elapsedRealtime();
        if (
            todaySteps == lastNotifiedSteps ||
            (todaySteps != 0 &&
                now - lastNotificationUpdateMs < 2500L &&
                Math.abs(todaySteps - lastNotifiedSteps) < 5)
        ) {
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        try {
            nm.notify(NOTIFICATION_ID, buildNotification(todaySteps));
            lastNotifiedSteps = todaySteps;
            lastNotificationUpdateMs = now;
        } catch (Exception ignored) {
            // Android 13+ 未授予通知权限时静默忽略，不影响后台硬件计步
        }
    }

    private Notification buildNotification(int todaySteps) {
        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, openAppIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_steps)
            .setContentTitle("轻衡健康 · 今日 " + todaySteps + " 步")
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentIntent)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            CHANNEL_ID,
            "实时计步服务",
            NotificationManager.IMPORTANCE_LOW
        );
        ch.setDescription("保持硬件协处理器在后台持续记录每日步数");
        ch.setShowBadge(false);
        ch.setSound(null, null);
        ch.enableVibration(false);
        nm.createNotificationChannel(ch);
    }

    public static void scheduleAllCheckpoints(Context context) {
        Context appCtx = context.getApplicationContext();
        schedulePreMidnightCheckpoint(appCtx);
        scheduleMidnightRollover(appCtx);
        schedulePeriodicCheckpoint(appCtx);
    }

    private static int immutableUpdateFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return flags;
    }

    private static void setDozeResilientAlarm(
        AlarmManager am,
        int type,
        long triggerAtMillis,
        PendingIntent pi
    ) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(type, triggerAtMillis, pi);
                } else {
                    am.setAndAllowWhileIdle(type, triggerAtMillis, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(type, triggerAtMillis, pi);
            } else {
                am.set(type, triggerAtMillis, pi);
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    /**
     * 借鉴 j4velin/Pedometer：通过 PendingIntent.getForegroundService 直接在 500ms 后重拉前台服务，
     * 提升划掉最近任务卡片后的即时恢复成功率。
     */
    private static void scheduleDirectForegroundRestart(Context context, long delayMs) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent svcIntent = new Intent(context.getApplicationContext(), StepCounterForegroundService.class);
        svcIntent.setAction(ACTION_START);
        PendingIntent pi =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? PendingIntent.getForegroundService(
                    context.getApplicationContext(),
                    DIRECT_FGS_RESTART_REQ_CODE,
                    svcIntent,
                    immutableUpdateFlags()
                )
                : PendingIntent.getService(
                    context.getApplicationContext(),
                    DIRECT_FGS_RESTART_REQ_CODE,
                    svcIntent,
                    immutableUpdateFlags()
                );
        setDozeResilientAlarm(
            am,
            AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + delayMs,
            pi
        );
    }

    /**
     * 借鉴 j4velin/Pedometer：在 min(次日零点, 当前 + 1 小时) 唤醒服务重绑硬件传感器并落盘。
     */
    private static void scheduleHourlyServiceWakeup(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar tomorrow = Calendar.getInstance();
        tomorrow.add(Calendar.DAY_OF_YEAR, 1);
        tomorrow.set(Calendar.HOUR_OF_DAY, 0);
        tomorrow.set(Calendar.MINUTE, 0);
        tomorrow.set(Calendar.SECOND, 5);
        tomorrow.set(Calendar.MILLISECOND, 0);

        long nextUpdate = Math.min(
            tomorrow.getTimeInMillis(),
            System.currentTimeMillis() + AlarmManager.INTERVAL_HOUR
        );
        Intent svcIntent = new Intent(context.getApplicationContext(), StepCounterForegroundService.class);
        svcIntent.setAction(ACTION_FLUSH);
        PendingIntent pi =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? PendingIntent.getForegroundService(
                    context.getApplicationContext(),
                    HOURLY_FGS_WAKE_REQ_CODE,
                    svcIntent,
                    immutableUpdateFlags()
                )
                : PendingIntent.getService(
                    context.getApplicationContext(),
                    HOURLY_FGS_WAKE_REQ_CODE,
                    svcIntent,
                    immutableUpdateFlags()
                );
        setDozeResilientAlarm(am, AlarmManager.RTC, nextUpdate, pi);
    }

    private static void scheduleRestartAlarm(Context context, long delayMs) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent restartIntent = new Intent(context, BootCompletedReceiver.class);
        restartIntent.setAction(BootCompletedReceiver.ACTION_RESTART_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            RESTART_REQ_CODE,
            restartIntent,
            immutableUpdateFlags()
        );
        setDozeResilientAlarm(
            am,
            AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + delayMs,
            pi
        );
    }

    private static void schedulePreMidnightCheckpoint(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar preMidnight = Calendar.getInstance();
        preMidnight.set(Calendar.HOUR_OF_DAY, 23);
        preMidnight.set(Calendar.MINUTE, 55);
        preMidnight.set(Calendar.SECOND, 0);
        preMidnight.set(Calendar.MILLISECOND, 0);
        if (preMidnight.getTimeInMillis() <= System.currentTimeMillis() + 60_000L) {
            preMidnight.add(Calendar.DAY_OF_YEAR, 1);
        }

        Intent intent = new Intent(context, BootCompletedReceiver.class);
        intent.setAction(BootCompletedReceiver.ACTION_PRE_MIDNIGHT_CHECKPOINT);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            PRE_MIDNIGHT_REQ_CODE,
            intent,
            immutableUpdateFlags()
        );
        setDozeResilientAlarm(am, AlarmManager.RTC_WAKEUP, preMidnight.getTimeInMillis(), pi);
    }

    private static void scheduleMidnightRollover(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar nextMidnight = Calendar.getInstance();
        nextMidnight.add(Calendar.DAY_OF_YEAR, 1);
        nextMidnight.set(Calendar.HOUR_OF_DAY, 0);
        nextMidnight.set(Calendar.MINUTE, 0);
        nextMidnight.set(Calendar.SECOND, 15);
        nextMidnight.set(Calendar.MILLISECOND, 0);

        Intent intent = new Intent(context, BootCompletedReceiver.class);
        intent.setAction(BootCompletedReceiver.ACTION_MIDNIGHT_ROLLOVER);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            MIDNIGHT_REQ_CODE,
            intent,
            immutableUpdateFlags()
        );
        setDozeResilientAlarm(am, AlarmManager.RTC_WAKEUP, nextMidnight.getTimeInMillis(), pi);
    }

    private static void schedulePeriodicCheckpoint(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, BootCompletedReceiver.class);
        intent.setAction(BootCompletedReceiver.ACTION_PERIODIC_CHECKPOINT);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            PERIODIC_REQ_CODE,
            intent,
            immutableUpdateFlags()
        );
        setDozeResilientAlarm(
            am,
            AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + PERIODIC_CHECKPOINT_INTERVAL_MS,
            pi
        );
    }

    private static String classifyActivity(int cadenceSpm) {
        if (cadenceSpm >= 145) return "run";
        if (cadenceSpm >= 118) return "brisk_walk";
        if (cadenceSpm >= 85) return "walk";
        if (cadenceSpm > 0) return "slow_walk";
        return "walk";
    }
}
