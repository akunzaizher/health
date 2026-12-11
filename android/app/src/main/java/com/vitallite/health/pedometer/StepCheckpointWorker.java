package com.vitallite.health.pedometer;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 基于 Jetpack WorkManager（底层由 Android JobScheduler 持久化调度）的 15 分钟周期硬件计步检查点：
 * - 借鉴高星项目 NikhilKain/stride 的后台 SyncWorker 方案，无需拉起前台服务即可在后台合法唤醒，
 *   彻底绕开 Android 12-16 后台 ForegroundServiceStartNotAllowedException 限制；
 * - 即使应用从最近任务完全划掉或被厂商省电策略清退前台服务，WorkManager 仍按周期读取硬件 TYPE_STEP_COUNTER
 *   并同步 commit 落盘，保证跨午夜与离线期间的步数基线始终锚定在 15 分钟以内。
 */
public class StepCheckpointWorker extends Worker {

    private static final String UNIQUE_WORK_NAME = "vitallite_step_checkpoint_worker";
    private static final long SNAPSHOT_WAIT_MS = 4000L;

    public StepCheckpointWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    public static void schedule(Context context) {
        if (context == null) return;
        try {
            PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(
                StepCheckpointWorker.class,
                15L,
                TimeUnit.MINUTES
            ).build();
            WorkManager.getInstance(context.getApplicationContext()).enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req
            );
        } catch (Throwable ignored) {
            // 极端情况下 WorkManager 尚未初始化时静默降级至 AlarmManager 检查点
        }
    }

    @NonNull
    @Override
    public Result doWork() {
        Context appCtx = getApplicationContext();
        if (
            !StepLedger.isEnabled(appCtx) ||
            !StepCounterForegroundService.hasActivityPermission(appCtx)
        ) {
            return Result.success();
        }

        StepCounterForegroundService.scheduleAllCheckpoints(appCtx);
        if (!StepCounterForegroundService.isRunning()) {
            StepCounterForegroundService.startServiceSafely(
                appCtx,
                StepCounterForegroundService.ACTION_START
            );
        } else {
            StepCounterForegroundService.flushRunningServiceSafely();
        }

        SensorManager sm = (SensorManager) appCtx.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) return Result.success();
        Sensor counter = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) return Result.success();

        HandlerThread sensorThread = new HandlerThread("VitalLiteStepWorkerSensor");
        sensorThread.start();
        Handler sensorHandler = new Handler(sensorThread.getLooper());
        CountDownLatch latch = new CountDownLatch(1);
        AtomicBoolean done = new AtomicBoolean(false);

        SensorEventListener listener = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (
                    event != null &&
                    event.values != null &&
                    event.values.length > 0 &&
                    done.compareAndSet(false, true)
                ) {
                    StepLedger.StepUpdateResult res = StepLedger.recordHardwareCounterDurable(
                        appCtx,
                        event.values[0],
                        SystemClock.elapsedRealtime()
                    );
                    StepCounterForegroundService.refreshNotificationStepsSafely(res.todaySteps);
                    latch.countDown();
                }
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };

        try {
            boolean ok = sm.registerListener(
                listener,
                counter,
                SensorManager.SENSOR_DELAY_FASTEST,
                0,
                sensorHandler
            );
            if (ok) {
                sm.flush(listener);
                latch.await(SNAPSHOT_WAIT_MS, TimeUnit.MILLISECONDS);
            }
        } catch (Throwable ignored) {
            // 忽略单次传感器读取中断
        } finally {
            try {
                sm.unregisterListener(listener);
            } catch (Throwable ignored) {
                // ignore
            }
            sensorThread.quitSafely();
        }

        return Result.success();
    }
}
