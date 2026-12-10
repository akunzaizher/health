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
import androidx.core.content.ContextCompat;
import com.vitallite.health.MainActivity;
import com.vitallite.health.R;
import java.lang.ref.WeakReference;
import java.util.Calendar;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android 硬件计步健康前台服务（START_STICKY + FOREGROUND_SERVICE_TYPE_HEALTH）：
 * - 优先监听系统低功耗硬件计步协处理器 Sensor.TYPE_STEP_COUNTER（显式 maxReportLatencyUs=0 降低批处理延迟，
 *   无此硬件的极少数机型回退 TYPE_STEP_DETECTOR）；
 * - 退回桌面、锁屏、亮屏解锁、跨零点或划掉后台卡片后，通过前台服务 + 非 FGS 依赖的定时硬件快照双重保障持续记账；
 * - 即使在 Android 12-16 限制后台拉起前台服务或极端省电模式强杀服务的情况下，
 *   2 小时周期检查点 + 23:55 午夜前锚定 + 00:00:15 零点切换 + 重开即时快照仍能完整无损补齐全部步数。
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
    private static final long PERIODIC_CHECKPOINT_INTERVAL_MS = 2L * 3600_000L;
    private static final long SNAPSHOT_TIMEOUT_MS = 1500L;

    private static final Handler sMainHandler = new Handler(Looper.getMainLooper());
    private static volatile boolean sRunning = false;
    private static volatile StepUpdateListener sListener = null;
    private static volatile WeakReference<StepCounterForegroundService> sInstance =
        new WeakReference<>(null);

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private boolean registered = false;
    private boolean dateReceiverRegistered = false;
    private boolean explicitlyStopped = false;
    private long lastStepEventMs = 0L;
    private long lastHardwareCallbackMs = 0L;
    private long lastNotificationUpdateMs = 0L;
    private int lastNotifiedSteps = -1;

    private final BroadcastReceiver dateChangeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String act = intent != null ? intent.getAction() : null;
            if (
                Intent.ACTION_DATE_CHANGED.equals(act) ||
                Intent.ACTION_TIMEZONE_CHANGED.equals(act)
            ) {
                // 跨零点/切时区时即使用户在熟睡（0 新步）也必须主动做一次全新硬件快照，
                // 避免 flush() 无回调导致 KEY_LAST_DATE 停留在昨日、次日晨间步数被误归昨日
                captureHardwareSnapshot(
                    StepCounterForegroundService.this,
                    true,
                    res -> {
                        lastNotifiedSteps = -1;
                        updateNotificationIfNeeded(
                            StepLedger.getTodaySteps(StepCounterForegroundService.this)
                        );
                    }
                );
                reRegisterSensor();
                scheduleAllCheckpoints(StepCounterForegroundService.this);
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
     * - 根据 Android Sensor HAL 规范，TYPE_STEP_COUNTER 注册新监听后会立即回吐当前累计开机步数，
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
            svc.lastNotifiedSteps = -1;
            svc.updateNotificationIfNeeded(todaySteps);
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
            // Android 12-16 在后台可能抛出 ForegroundServiceStartNotAllowedException，交由快照检查点兜底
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
            if (stepCounterSensor == null) {
                stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            }
        }
        createNotificationChannel();
        sInstance = new WeakReference<>(this);
        registerDateChangeReceiver();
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
        ensureSensorRegistered();
        if (ACTION_FLUSH.equals(action)) {
            flushRunningServiceSafely();
            captureHardwareSnapshot(
                this,
                true,
                res -> updateNotificationIfNeeded(StepLedger.getTodaySteps(this))
            );
        }
        scheduleAllCheckpoints(this);
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // 用户从最近任务划掉应用前先立刻冲刷并同步落盘当前硬件步数，同时调度自恢复与全套后台检查点
        if (StepLedger.isEnabled(this) && hasActivityPermission(this)) {
            flushRunningServiceSafely();
            captureHardwareSnapshot(this, true, null);
            scheduleAllCheckpoints(this);
            scheduleRestartAlarm(this, 1500L);
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        flushRunningServiceSafely();
        unregisterDateChangeReceiver();
        unregisterSensor();
        sInstance = new WeakReference<>(null);
        sRunning = false;
        if (!explicitlyStopped && StepLedger.isEnabled(this) && hasActivityPermission(this)) {
            scheduleAllCheckpoints(this);
        }
    }

    private void registerDateChangeReceiver() {
        if (dateReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_DATE_CHANGED);
            filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(dateChangeReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(dateChangeReceiver, filter);
            }
            dateReceiverRegistered = true;
        } catch (Exception ignored) {
            dateReceiverRegistered = false;
        }
    }

    private void unregisterDateChangeReceiver() {
        if (!dateReceiverRegistered) return;
        try {
            unregisterReceiver(dateChangeReceiver);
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

        StepLedger.StepUpdateResult res = null;
        if (event.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
            res = StepLedger.recordHardwareCounter(this, event.values[0], SystemClock.elapsedRealtime());
        } else if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            res = StepLedger.recordStepDetectorIncrement(this, 1);
        }

        if (res == null) return;

        long nowMs = SystemClock.elapsedRealtime();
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
        Sensor target = stepCounterSensor != null ? stepCounterSensor : stepDetectorSensor;
        if (target == null) return;
        try {
            // 显式指定 maxReportLatencyUs = 0，避免部分机型硬件 FIFO 过度批处理导致后台/亮屏计步延迟
            registered = sensorManager.registerListener(this, target, SensorManager.SENSOR_DELAY_UI, 0);
            if (registered) {
                lastHardwareCallbackMs = SystemClock.elapsedRealtime();
            }
        } catch (Exception ignored) {
            registered = false;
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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            lastNotifiedSteps = todaySteps;
            lastNotificationUpdateMs = SystemClock.elapsedRealtime();
            return true;
        } catch (Exception ignored) {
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
                now - lastNotificationUpdateMs < 3000L &&
                Math.abs(todaySteps - lastNotifiedSteps) < 10)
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
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("轻衡健康 · 今日 " + todaySteps + " 步")
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(type, triggerAtMillis, pi);
            } else {
                am.set(type, triggerAtMillis, pi);
            }
        } catch (Exception ignored) {
            // ignore
        }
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
