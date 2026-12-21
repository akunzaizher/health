package com.vitallite.health;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import com.vitallite.health.ble.BleScalePlugin;
import com.vitallite.health.location.PreciseLocationPlugin;
import com.vitallite.health.pedometer.BackgroundPedometerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundPedometerPlugin.class);
        registerPlugin(BleScalePlugin.class);
        registerPlugin(PreciseLocationPlugin.class);
        super.onCreate(savedInstanceState);
        enableNativeHighRefreshRate();
    }

    /**
     * 主动向系统申请当前屏幕支持的最高刷新率档位（90/120/144Hz），
     * 避免部分 Android 机型对 WebView 默认限帧 60Hz。
     */
    private void enableNativeHighRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        try {
            Window window = getWindow();
            if (window == null) return;
            Display display =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
            if (display == null) return;

            Display.Mode current = display.getMode();
            Display.Mode best = current;
            for (Display.Mode mode : display.getSupportedModes()) {
                if (
                    mode.getPhysicalWidth() == current.getPhysicalWidth() &&
                    mode.getPhysicalHeight() == current.getPhysicalHeight() &&
                    mode.getRefreshRate() > best.getRefreshRate()
                ) {
                    best = mode;
                }
            }
            if (best.getModeId() != current.getModeId()) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.preferredDisplayModeId = best.getModeId();
                window.setAttributes(lp);
            }
        } catch (Throwable ignored) {
            // 忽略极端 ROM 限制，回退系统默认刷新率
        }
    }
}
