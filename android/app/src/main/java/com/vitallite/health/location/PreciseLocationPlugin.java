package com.vitallite.health.location;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.vitallite.health.pedometer.StepCounterForegroundService;

/**
 * Capacitor 原生精准定位插件（Android LocationManager，零 GMS 依赖）：
 * - API 31+ 优先使用 FUSED_PROVIDER + GPS_PROVIDER，旧版使用 GPS_PROVIDER + NETWORK_PROVIDER；
 * - 精准区分 precise（ACCESS_FINE_LOCATION）与 approximate（仅 ACCESS_COARSE_LOCATION）；
 * - 持续检测到高速移动（>= 4.8 m/s 持续 8s）时联动 StepCounterForegroundService 屏蔽乘车颠簸误计。
 */
@CapacitorPlugin(
    name = "PreciseLocation",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        )
    }
)
public class PreciseLocationPlugin extends Plugin {

    @Nullable
    private LocationManager locationManager;
    private boolean isTracking = false;
    private boolean wantTracking = false;

    private boolean vehicleSuppressed = false;
    private long highSpeedSinceMs = 0L;
    private long lowSpeedSinceMs = 0L;
    private long lastHighSpeedMs = 0L;

    private final LocationListener locationListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            handleLocation(location);
        }

        @Override
        public void onProviderEnabled(@NonNull String provider) {}

        @Override
        public void onProviderDisabled(@NonNull String provider) {
            if (!isSystemLocationEnabled()) {
                emitLocationError("请先开启手机定位服务");
            }
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {}
    };

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (wantTracking && !isTracking && hasAnyLocationPermission()) {
            startLocationUpdatesInternal();
        }
    }

    @Override
    protected void handleOnPause() {
        stopLocationUpdatesInternal();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        wantTracking = false;
        stopLocationUpdatesInternal();
        StepCounterForegroundService.setVehicleSuppressionActive(false);
        super.handleOnDestroy();
    }

    private boolean hasFineLocation() {
        Context ctx = getContext();
        if (ctx == null) return false;
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private boolean hasCoarseLocation() {
        Context ctx = getContext();
        if (ctx == null) return false;
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private boolean hasAnyLocationPermission() {
        return hasFineLocation() || hasCoarseLocation();
    }

    private String resolvePermissionState() {
        if (hasAnyLocationPermission()) return "granted";
        PermissionState st = getPermissionState("location");
        if (st == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    private String resolveAccuracyLevel() {
        if (hasFineLocation()) return "precise";
        if (hasCoarseLocation()) return "approximate";
        return "unknown";
    }

    private boolean isSystemLocationEnabled() {
        Context ctx = getContext();
        if (ctx == null) return false;
        LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return lm.isLocationEnabled();
        }
        try {
            return (
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            );
        } catch (Exception ignored) {
            return false;
        }
    }

    private JSObject buildPermissionPayload() {
        JSObject res = new JSObject();
        res.put("permissionState", resolvePermissionState());
        res.put("accuracyLevel", resolveAccuracyLevel());
        res.put("locationEnabled", isSystemLocationEnabled());
        return res;
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void requestPrecisePermission(PluginCall call) {
        if (hasFineLocation()) {
            call.resolve(buildPermissionPayload());
            return;
        }
        requestPermissionForAlias("location", call, "locationPermissionCallback");
    }

    @PermissionCallback
    private void locationPermissionCallback(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        wantTracking = true;
        if (!hasAnyLocationPermission()) {
            call.reject("未获得定位权限");
            return;
        }
        if (!isSystemLocationEnabled()) {
            call.reject("请先开启手机定位服务");
            return;
        }
        boolean ok = startLocationUpdatesInternal();
        JSObject res = new JSObject();
        res.put("started", ok);
        call.resolve(res);
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        wantTracking = false;
        stopLocationUpdatesInternal();
        vehicleSuppressed = false;
        StepCounterForegroundService.setVehicleSuppressionActive(false);
        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject res = buildPermissionPayload();
        res.put("tracking", isTracking);
        res.put("vehicleSuppressed", vehicleSuppressed);
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    private boolean startLocationUpdatesInternal() {
        Context ctx = getContext();
        if (ctx == null || !hasAnyLocationPermission()) return false;
        if (locationManager == null) {
            locationManager = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        }
        if (locationManager == null) return false;

        stopLocationUpdatesInternal();
        boolean registered = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (locationManager.getAllProviders().contains(LocationManager.FUSED_PROVIDER)) {
                    locationManager.requestLocationUpdates(
                        LocationManager.FUSED_PROVIDER,
                        2000L,
                        3.0f,
                        locationListener,
                        Looper.getMainLooper()
                    );
                    registered = true;
                }
            }
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    2000L,
                    3.0f,
                    locationListener,
                    Looper.getMainLooper()
                );
                registered = true;
            }
            if (
                !registered &&
                locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            ) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    3000L,
                    5.0f,
                    locationListener,
                    Looper.getMainLooper()
                );
                registered = true;
            }
        } catch (Exception ignored) {
            registered = false;
        }
        isTracking = registered;
        return registered;
    }

    private void stopLocationUpdatesInternal() {
        if (locationManager != null && isTracking) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {
                // ignore
            }
        }
        isTracking = false;
    }

    private void handleLocation(@NonNull Location location) {
        long tsMs = location.getTime() > 0L ? location.getTime() : System.currentTimeMillis();
        float accuracyM = location.hasAccuracy() ? location.getAccuracy() : 999f;
        float speedMps = location.hasSpeed() ? Math.max(0f, location.getSpeed()) : -1f;

        if (vehicleSuppressed && lastHighSpeedMs > 0L && tsMs - lastHighSpeedMs > 25_000L) {
            vehicleSuppressed = false;
            highSpeedSinceMs = 0L;
            lowSpeedSinceMs = 0L;
            StepCounterForegroundService.setVehicleSuppressionActive(false);
        }

        if (speedMps >= 0f && accuracyM <= 35f) {
            if (speedMps >= 4.8f) {
                lastHighSpeedMs = tsMs;
                lowSpeedSinceMs = 0L;
                if (highSpeedSinceMs == 0L) {
                    highSpeedSinceMs = tsMs;
                } else if (tsMs - highSpeedSinceMs >= 8000L) {
                    vehicleSuppressed = true;
                    StepCounterForegroundService.setVehicleSuppressionActive(true);
                }
            } else if (speedMps <= 2.5f) {
                highSpeedSinceMs = 0L;
                if (vehicleSuppressed) {
                    if (lowSpeedSinceMs == 0L) {
                        lowSpeedSinceMs = tsMs;
                    } else if (tsMs - lowSpeedSinceMs >= 6000L) {
                        vehicleSuppressed = false;
                        lowSpeedSinceMs = 0L;
                        StepCounterForegroundService.setVehicleSuppressionActive(false);
                    }
                }
            } else {
                lowSpeedSinceMs = 0L;
            }
        }

        JSObject payload = new JSObject();
        payload.put("latitude", location.getLatitude());
        payload.put("longitude", location.getLongitude());
        payload.put("accuracyM", accuracyM);
        if (speedMps >= 0f) {
            payload.put("speedMps", speedMps);
        }
        payload.put("timestampMs", tsMs);
        payload.put("provider", location.getProvider() != null ? location.getProvider() : "gps");
        payload.put("accuracyLevel", resolveAccuracyLevel());
        payload.put("vehicleSuppressed", vehicleSuppressed);
        notifyListeners("locationUpdate", payload);
    }

    private void emitLocationError(String message) {
        JSObject payload = new JSObject();
        payload.put("message", message);
        notifyListeners("locationError", payload);
    }
}
