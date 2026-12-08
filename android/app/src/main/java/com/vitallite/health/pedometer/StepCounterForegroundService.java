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
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;
import android.os.SystemClock;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.vitallite.health.MainActivity;
import com.vitallite.health.R;
import java.lang.ref.WeakReference;
import java.util.Calendar;

/**
 * Android 硬件计步健康前台服务（START_STICKY + FOREGROUND_SERVICE_TYPE_HEALTH）：
 * - 优先监听系统低功耗硬件计步协处理器 Sensor.TYPE_STEP_COUNTER（无此硬件的极少数机型回退 TYPE_STEP_DETECTOR）；
 * - 退回桌面、锁屏、划掉应用后台卡片后继续由系统硬件持续计步并自动持久化；
 * - 即使在极端省电模式下被厂商强杀，重启应用后仍可通过 TYPE_STEP_COUNTER 硬件累计差值无损补齐全部步数。
 */
public class StepCounterForegroundService extends Service implements SensorEventListener {

    public interface StepUpdateListener {
        void onStepsUpdated(
            int delta,
            int todaySteps,
            String dateKey,
            int cadenceSpm,
            String activity
        );
    }

    public static final String ACTION_START = "com.vitallite.health.pedometer.ACTION_START";
    public static final String ACTION_STOP = "com.vitallite.health.pedometer.ACTION_STOP";
    public static final String ACTION_FLUSH = "com.vitallite.health.pedometer.ACTION_FLUSH";

    private static final String CHANNEL_ID = "vitallite_pedometer_channel";
    private static final int NOTIFICATION_ID = 4109;
    private static final int RESTART_REQ_CODE = 4110;
    private static final int MIDNIGHT_REQ_CODE = 4111;

    private static volatile boolean sRunning = false;
    private static volatile StepUpdateListener sListener = null;
    private static volatile WeakReference<StepCounterForegroundService> sInstance =
        new WeakReference<>(null);

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private boolean registered = false;
    private boolean dateReceiverRegistered = false;
    private long lastStepEventMs = 0L;
    private long lastNotificationUpdateMs = 0L;
    private int lastNotifiedSteps = -1;

    private final BroadcastReceiver dateChangeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (sensorManager != null && registered) {
                try {
                    sensorManager.flush(StepCounterForegroundService.this);
                } catch (Exception ignored) {
                    // ignore
                }
            }
            updateNotificationIfNeeded(StepLedger.getTodaySteps(StepCounterForegroundService.this));
            scheduleMidnightRollover();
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
        } catch (Exception ignored) {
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

        sRunning = true;
        ensureSensorRegistered();
        if (ACTION_FLUSH.equals(action) && sensorManager != null && registered) {
            try {
                sensorManager.flush(this);
            } catch (Exception ignored) {
                // ignore
            }
        }
        scheduleMidnightRollover();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        // 用户从最近任务划掉应用后，若仍开启计步，调度延迟自恢复以保持后台实时通知与跨日落盘
        if (StepLedger.isEnabled(this) && hasActivityPermission(this)) {
            scheduleRestartAlarm(1500L);
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        unregisterDateChangeReceiver();
        unregisterSensor();
        sInstance = new WeakReference<>(null);
        sRunning = false;
    }

    private void registerDateChangeReceiver() {
        if (dateReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_DATE_CHANGED);
            filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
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
            updateNotificationIfNeeded(res.todaySteps);
        }

        StepUpdateListener listener = sListener;
        if (listener != null) {
            listener.onStepsUpdated(res.delta, res.todaySteps, res.dateKey, cadenceSpm, activity);
        }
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
            registered = sensorManager.registerListener(this, target, SensorManager.SENSOR_DELAY_NORMAL);
        } catch (Exception ignored) {
            registered = false;
        }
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
            (now - lastNotificationUpdateMs < 3000L && Math.abs(todaySteps - lastNotifiedSteps) < 10)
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

    private void scheduleRestartAlarm(long delayMs) {
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent restartIntent = new Intent(this, BootCompletedReceiver.class);
        restartIntent.setAction(BootCompletedReceiver.ACTION_RESTART_SERVICE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(this, RESTART_REQ_CODE, restartIntent, flags);
        long triggerAt = SystemClock.elapsedRealtime() + delayMs;
        try {
            am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
        } catch (Exception ignored) {
            // ignore
        }
    }

    private void scheduleMidnightRollover() {
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar nextMidnight = Calendar.getInstance();
        nextMidnight.add(Calendar.DAY_OF_YEAR, 1);
        nextMidnight.set(Calendar.HOUR_OF_DAY, 0);
        nextMidnight.set(Calendar.MINUTE, 0);
        nextMidnight.set(Calendar.SECOND, 10);
        nextMidnight.set(Calendar.MILLISECOND, 0);

        Intent intent = new Intent(this, BootCompletedReceiver.class);
        intent.setAction(BootCompletedReceiver.ACTION_MIDNIGHT_ROLLOVER);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(this, MIDNIGHT_REQ_CODE, intent, flags);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextMidnight.getTimeInMillis(), pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, nextMidnight.getTimeInMillis(), pi);
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    private static String classifyActivity(int cadenceSpm) {
        if (cadenceSpm >= 145) return "run";
        if (cadenceSpm >= 118) return "brisk_walk";
        if (cadenceSpm >= 85) return "walk";
        if (cadenceSpm > 0) return "slow_walk";
        return "walk";
    }
}
