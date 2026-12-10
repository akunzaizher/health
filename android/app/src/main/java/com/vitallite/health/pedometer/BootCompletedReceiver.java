package com.vitallite.health.pedometer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.UserManager;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 监听系统开机、应用升级、跨零点日切、午夜前预锚定、2 小时周期检查点与被划掉后的自恢复广播：
 * - 在允许启动前台服务时自动拉起 StepCounterForegroundService；
 * - 即使在 Android 12-16 限制后台拉起健康前台服务（ForegroundServiceStartNotAllowedException）的场景下，
 *   也会通过 goAsync() 直接做一次低耗时硬件 TYPE_STEP_COUNTER 即时快照并同步 commit 落盘，
 *   并续约全部后台检查点，保证关闭/后台期间步数永不丢失且跨日归属精准。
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

        boolean isKnownAction =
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
            !StepLedger.isEnabled(context) ||
            !StepCounterForegroundService.hasActivityPermission(context)
        ) {
            return;
        }

        // 先续约全套检查点，确保无论后续前台服务是否被系统限制，周期锚定链条始终不断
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

        // 无论前台服务拉起成功与否，均通过 goAsync() 直接读取一次硬件计步芯片并同步落盘（< 1.5s），
        // 彻底规避 Android 12-16 后台 FGS 限制以及熟睡期 flush() 无事件回调导致的跨日漏记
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

        mainHandler.postDelayed(finishSafely, 2500L);
        StepCounterForegroundService.captureHardwareSnapshot(
            context,
            true,
            res -> finishSafely.run()
        );
    }
}
