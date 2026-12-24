package com.vitallite.health;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.vitallite.health.ble.BleScaleBackgroundLedger;
import com.vitallite.health.ble.BleScaleBackgroundService;
import com.vitallite.health.ble.BleScalePlugin;
import com.vitallite.health.location.PreciseLocationPlugin;
import com.vitallite.health.pedometer.BackgroundPedometerPlugin;
import com.vitallite.health.pedometer.StepCounterForegroundService;
import com.vitallite.health.pedometer.StepLedger;

public class MainActivity extends BridgeActivity {

    private DisplayManager displayManager;
    private float lastAppliedRefreshRate = 60f;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private final DisplayManager.DisplayListener displayListener =
        new DisplayManager.DisplayListener() {
            @Override
            public void onDisplayAdded(int displayId) {
                enableNativeHighRefreshRate();
            }

            @Override
            public void onDisplayRemoved(int displayId) {
                // ignore
            }

            @Override
            public void onDisplayChanged(int displayId) {
                enableNativeHighRefreshRate();
            }
        };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundPedometerPlugin.class);
        registerPlugin(BleScalePlugin.class);
        registerPlugin(PreciseLocationPlugin.class);
        super.onCreate(savedInstanceState);

        displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        if (displayManager != null) {
            displayManager.registerDisplayListener(displayListener, mainHandler);
        }
        enableNativeHighRefreshRate();
        enableWebViewHardwareAcceleration();

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (
                        getBridge() != null &&
                        getBridge().getWebView() != null &&
                        getBridge().getWebView().canGoBack()
                    ) {
                        getBridge().getWebView().goBack();
                        return;
                    }
                    exitAppCompletely();
                }
            }
        );
    }

    private void exitAppCompletely() {
        try {
            if (StepLedger.isEnabled(this) && StepCounterForegroundService.hasActivityPermission(this)) {
                StepCounterForegroundService.flushRunningServiceSafely();
                if (!StepCounterForegroundService.isRunning()) {
                    StepCounterForegroundService.startServiceSafely(
                        this,
                        StepCounterForegroundService.ACTION_START
                    );
                }
            }
        } catch (Throwable ignored) {
            // ignore
        }
        try {
            if (
                BleScaleBackgroundLedger.isWatchEnabled(this) &&
                BleScaleBackgroundService.hasBlePermissions(this)
            ) {
                BleScaleBackgroundService.setForegroundUiActive(this, false);
            }
        } catch (Throwable ignored) {
            // ignore
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            finishAndRemoveTask();
        } else {
            finish();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        enableNativeHighRefreshRate();
        enableWebViewHardwareAcceleration();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableNativeHighRefreshRate();
        }
    }

    @Override
    public void onDestroy() {
        if (displayManager != null) {
            try {
                displayManager.unregisterDisplayListener(displayListener);
            } catch (Throwable ignored) {
                // ignore
            }
        }
        mainHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private void enableWebViewHardwareAcceleration() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                if (webView.getLayerType() != View.LAYER_TYPE_HARDWARE) {
                    webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                }
                webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            }
        } catch (Throwable ignored) {
            // 忽略极端 ROM 限制
        }
    }

    private void pushDisplayHzToWebView(float refreshRate) {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                final int hz = Math.max(60, Math.round(refreshRate));
                WebView webView = getBridge().getWebView();
                webView.post(() -> {
                    try {
                        webView.evaluateJavascript("window.__VL_DISPLAY_HZ__=" + hz + ";", null);
                    } catch (Throwable ignored) {
                        // ignore
                    }
                });
            }
        } catch (Throwable ignored) {
            // ignore
        }
    }

    /**
     * 主动向系统申请当前分辨率下支持的最高物理刷新率（无上限），
     * 同时设置 preferredDisplayModeId 与 preferredRefreshRate，避免部分 Android ROM 对 WebView 锁低刷。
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

            float targetHz = best.getRefreshRate();
            WindowManager.LayoutParams lp = window.getAttributes();
            boolean changed = false;
            if (lp.preferredDisplayModeId != best.getModeId()) {
                lp.preferredDisplayModeId = best.getModeId();
                changed = true;
            }
            if (Math.abs(lp.preferredRefreshRate - targetHz) > 0.5f) {
                lp.preferredRefreshRate = targetHz;
                changed = true;
            }
            if (changed) {
                window.setAttributes(lp);
            }

            if (Math.abs(lastAppliedRefreshRate - targetHz) > 0.5f || targetHz > 60f) {
                lastAppliedRefreshRate = targetHz;
                pushDisplayHzToWebView(targetHz);
            }
        } catch (Throwable ignored) {
            // 忽略极端 ROM 限制，回退系统默认刷新率
        }
    }
}
