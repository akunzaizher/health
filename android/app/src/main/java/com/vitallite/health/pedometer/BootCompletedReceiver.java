package com.vitallite.health.pedometer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 监听系统开机、应用升级、跨零点日切与被划掉后的自恢复广播，
 * 在用户未主动关闭实时计步时自动唤醒硬件计步前台服务。
 */
public class BootCompletedReceiver extends BroadcastReceiver {

    public static final String ACTION_RESTART_SERVICE =
        "com.vitallite.health.pedometer.ACTION_RESTART_SERVICE";
    public static final String ACTION_MIDNIGHT_ROLLOVER =
        "com.vitallite.health.pedometer.ACTION_MIDNIGHT_ROLLOVER";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        if (!StepLedger.isEnabled(context)) return;

        if (
            Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) ||
            ACTION_RESTART_SERVICE.equals(action)
        ) {
            StepCounterForegroundService.startServiceSafely(
                context,
                StepCounterForegroundService.ACTION_START
            );
        } else if (ACTION_MIDNIGHT_ROLLOVER.equals(action)) {
            StepCounterForegroundService.startServiceSafely(
                context,
                StepCounterForegroundService.ACTION_FLUSH
            );
        }
    }
}
