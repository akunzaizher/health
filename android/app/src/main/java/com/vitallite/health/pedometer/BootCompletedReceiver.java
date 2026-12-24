package com.vitallite.health.pedometer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.UserManager;
import com.vitallite.health.ble.BleScaleBackgroundLedger;
import com.vitallite.health.ble.BleScaleBackgroundService;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 监听系统开机、关机落盘、应用升级、跨零点日切、午夜前预锚定、2 小时周期检查点与被划掉后的自恢复广播：
 * - 始终续约 Jetpack WorkManager 15 分钟周期任务与全套 AlarmManager 检查点；
 * - 即使在 Android 12-16 限制后台拉起健康前台服务（ForegroundServiceStartNotAllowedException）的场景下，
 *   也会通过 goAsync() 直接读取硬件 TYPE_STEP_COUNTER 并同步 commit 落盘，保证关闭/后台期间步数永不丢失。
 */
public class BootCompletedReceiver extends BroadcastReceiver {

    public static final String ACTION_RESTART_SERVICE =
        "com.vitallite.health.pedometer.ACTION_RESTART_SERVICE";
    public static final String ACTION_MIDNIGHT_ROLLOVER =
        "com.vitallite.health.pedometer.ACTION_MIDNIGHT_ROLLOVER";
    public static final String ACTION_PRE_MIDNIGHT_CHECKPOINT =
        "com.vitallite.health.pedometer.ACTION_PRE_MIDNIGHT_CHECKPOINT";
    public static final String ACTION_PERIODIC_CHECKPOINT =
        "com.vitallite.health.pedometer.ACTION_PERIODIC_CHECKPOINT";

    private static final String ACTION_QUICKBOOT_POWERON =
        "android.intent.action.QUICKBOOT_POWERON";
    private static final String ACTION_HTC_QUICKBOOT_POWERON =
        "com.htc.intent.action.QUICKBOOT_POWERON";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            UserManager um = (UserManager) context.getSystemService(Context.USER_SERVICE);
            if (um != null && !um.isUserUnlocked()) {
                return;
            }
        }

        boolean isShutdown = Intent.ACTION_SHUTDOWN.equals(action);
        boolean isKnownAction =
            isShutdown ||
            Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) ||
            ACTION_QUICKBOOT_POWERON.equals(action) ||
            ACTION_HTC_QUICKBOOT_POWERON.equals(action) ||
            ACTION_RESTART_SERVICE.equals(action) ||
            ACTION_MIDNIGHT_ROLLOVER.equals(action) ||
            ACTION_PRE_MIDNIGHT_CHECKPOINT.equals(action) ||
            ACTION_PERIODIC_CHECKPOINT.equals(action);
        if (!isKnownAction) return;

        if (
            !isShutdown &&
            BleScaleBackgroundLedger.isWatchEnabled(context) &&
            BleScaleBackgroundService.hasBlePermissions(context)
        ) {
            BleScaleBackgroundService.startServiceSafely(
                context,
                BleScaleBackgroundService.ACTION_WATCH
            );
        }

        if (
            !StepLedger.isEnabled(context) ||
            !StepCounterForegroundService.hasActivityPermission(context)
        ) {
            return;
        }

        if (!isShutdown) {
            // 先续约 WorkManager + AlarmManager 检查点，确保周期锚定链条始终不断
            StepCheckpointWorker.schedule(context);
            StepCounterForegroundService.scheduleAllCheckpoints(context);

            boolean isCheckpointAction =
                ACTION_MIDNIGHT_ROLLOVER.equals(action) ||
                ACTION_PRE_MIDNIGHT_CHECKPOINT.equals(action) ||
                ACTION_PERIODIC_CHECKPOINT.equals(action);

            if (isCheckpointAction) {
                if (StepCounterForegroundService.isRunning()) {
                    StepCounterForegroundService.startServiceSafely(
                        context,
                        StepCounterForegroundService.ACTION_FLUSH
                    );
                } else {
                    StepCounterForegroundService.startServiceSafely(
                        context,
                        StepCounterForegroundService.ACTION_START
                    );
                }
            } else {
                StepCounterForegroundService.startServiceSafely(
                    context,
                    StepCounterForegroundService.ACTION_START
                );
            }
        }

        // 无论前台服务拉起成功与否（或关机前），均通过 goAsync() 直接读取硬件计步芯片并同步 commit 落盘
        final PendingResult pendingResult = goAsync();
        final AtomicBoolean finished = new AtomicBoolean(false);
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final Runnable finishSafely = () -> {
            if (finished.compareAndSet(false, true)) {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {
                    // ignore
                }
            }
        };

        mainHandler.postDelayed(finishSafely, 3200L);
        StepCounterForegroundService.captureHardwareSnapshot(
            context,
            true,
            res -> finishSafely.run()
        );
    }
}
