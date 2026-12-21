package com.vitallite.health.ble;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Queue;
import java.util.Set;
import java.util.UUID;

/**
 * Capacitor 原生蓝牙体脂秤插件（Android）：
 * - 支持蚂蚁阿福沃莱款 AFU-WL-TZ-A1（0xFFB0 / 0xFFB1 / 0xFFB2）、Chipsea（0xFFF0）及蓝牙标准秤（0x181D / 0x181B）；
 * - 串行 CCCD 写入队列避免并发订阅丢回调；
 * - 支持低功耗 autoWatch 自动守候上秤广播并连接读数。
 */
@CapacitorPlugin(
    name = "BleScale",
    permissions = {
        @Permission(
            alias = "bleModern",
            strings = {
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            }
        ),
        @Permission(
            alias = "bleLegacy",
            strings = { Manifest.permission.ACCESS_FINE_LOCATION }
        )
    }
)
public class BleScalePlugin extends Plugin {

    private static final UUID CCCD_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final Set<String> TARGET_NOTIFY_SHORT = new HashSet<>(
        Arrays.asList("ffb2", "fff1", "fff4", "2a9d", "2a9c")
    );
    private static final Set<String> TARGET_SERVICE_SHORT = new HashSet<>(
        Arrays.asList("ffb0", "fff0", "181d", "181b")
    );

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Queue<BluetoothGattCharacteristic> subscribeQueue = new ArrayDeque<>();

    @Nullable
    private BluetoothAdapter bluetoothAdapter;
    @Nullable
    private BluetoothLeScanner leScanner;
    @Nullable
    private BluetoothGatt activeGatt;
    @Nullable
    private String activeDeviceId;
    @Nullable
    private String activeDeviceName;

    private boolean isScanning = false;
    private boolean isSubscribing = false;
    private boolean autoWatchEnabled = false;
    @Nullable
    private String watchDeviceId = null;
    @Nullable
    private String watchDeviceName = null;
    private boolean inForeground = true;
    private boolean isConnecting = false;
    private boolean isConnected = false;

    private final Runnable stopScanTimeoutRunnable = this::stopScanInternal;
    private final Runnable restartWatchRunnable = () -> {
        if (autoWatchEnabled && inForeground && !isConnected && !isConnecting) {
            startAutoWatchScanInternal();
        }
    };

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, @NonNull ScanResult result) {
            BluetoothDevice device = result.getDevice();
            if (device == null) return;

            String address = device.getAddress();
            String name = null;
            try {
                name = device.getName();
            } catch (SecurityException ignored) {
                // ignore
            }
            if ((name == null || name.isEmpty()) && result.getScanRecord() != null) {
                name = result.getScanRecord().getDeviceName();
            }

            List<String> serviceUuids = new ArrayList<>();
            if (result.getScanRecord() != null && result.getScanRecord().getServiceUuids() != null) {
                for (ParcelUuid pu : result.getScanRecord().getServiceUuids()) {
                    if (pu != null && pu.getUuid() != null) {
                        serviceUuids.add(pu.getUuid().toString().toLowerCase(Locale.US));
                    }
                }
            }

            JSObject payload = new JSObject();
            payload.put("deviceId", address);
            if (name != null && !name.isEmpty()) payload.put("name", name);
            payload.put("rssi", result.getRssi());
            JSArray uuidArr = new JSArray();
            for (String u : serviceUuids) uuidArr.put(u);
            payload.put("serviceUuids", uuidArr);
            notifyListeners("deviceDiscovered", payload);

            if (autoWatchEnabled && !isConnected && !isConnecting && matchesWatchTarget(address, name)) {
                stopScanInternal();
                connectToDevice(address, name, null);
            }
        }

        @Override
        public void onScanFailed(int errorCode) {
            isScanning = false;
            emitBleError("蓝牙扫描失败（错误码 " + errorCode + "）");
        }
    };

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(@NonNull BluetoothGatt gatt, int status, int newState) {
            BluetoothDevice dev = gatt.getDevice();
            String id = dev != null ? dev.getAddress() : activeDeviceId;
            String name = activeDeviceName;
            try {
                if (dev != null && dev.getName() != null && !dev.getName().isEmpty()) {
                    name = dev.getName();
                }
            } catch (SecurityException ignored) {
                // ignore
            }

            if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                isConnecting = false;
                isConnected = true;
                activeDeviceId = id;
                activeDeviceName = name;
                emitConnectionState(id, name, "connected");
                try {
                    gatt.discoverServices();
                } catch (SecurityException e) {
                    emitBleError("蓝牙服务发现失败，请检查蓝牙连接权限");
                }
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                isConnecting = false;
                isConnected = false;
                isSubscribing = false;
                subscribeQueue.clear();
                closeActiveGatt();
                emitConnectionState(id, name, "disconnected");
                scheduleAutoWatchRetry();
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(@NonNull BluetoothGatt gatt, int status) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                emitBleError("体脂秤服务发现失败");
                return;
            }
            subscribeQueue.clear();
            for (BluetoothGattService svc : gatt.getServices()) {
                String svc16 = uuidShort16(svc.getUuid());
                boolean isTargetService = TARGET_SERVICE_SHORT.contains(svc16);
                for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
                    int props = ch.getProperties();
                    boolean canNotify =
                        (props & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ||
                        (props & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0;
                    if (!canNotify) continue;
                    String ch16 = uuidShort16(ch.getUuid());
                    if (isTargetService || TARGET_NOTIFY_SHORT.contains(ch16)) {
                        subscribeQueue.offer(ch);
                    }
                }
            }
            drainSubscribeQueue(gatt);
        }

        @Override
        public void onDescriptorWrite(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattDescriptor descriptor,
            int status
        ) {
            isSubscribing = false;
            drainSubscribeQueue(gatt);
        }

        // Android 12 及以下回调
        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic
        ) {
            byte[] val = characteristic.getValue();
            if (val != null && val.length > 0) {
                emitCharacteristicValue(gatt, characteristic, val);
            }
        }

        // Android 13+ 回调
        @Override
        public void onCharacteristicChanged(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic,
            @NonNull byte[] value
        ) {
            if (value.length > 0) {
                emitCharacteristicValue(gatt, characteristic, value);
            }
        }
    };

    @Override
    public void load() {
        super.load();
        refreshAdapter();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        inForeground = true;
        refreshAdapter();
        if (autoWatchEnabled && !isConnected && !isConnecting && hasBlePermissions()) {
            startAutoWatchScanInternal();
        }
    }

    @Override
    protected void handleOnPause() {
        inForeground = false;
        stopScanInternal();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        autoWatchEnabled = false;
        mainHandler.removeCallbacksAndMessages(null);
        stopScanInternal();
        closeActiveGatt();
        super.handleOnDestroy();
    }

    private void refreshAdapter() {
        Context ctx = getContext();
        if (ctx == null) return;
        BluetoothManager bm = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        if (bm != null) {
            bluetoothAdapter = bm.getAdapter();
            if (bluetoothAdapter != null) {
                leScanner = bluetoothAdapter.getBluetoothLeScanner();
            }
        }
    }

    private boolean isHardwareSupported() {
        Context ctx = getContext();
        if (ctx == null) return false;
        return ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE);
    }

    private boolean isBluetoothEnabled() {
        refreshAdapter();
        return bluetoothAdapter != null && bluetoothAdapter.isEnabled();
    }

    private boolean hasBlePermissions() {
        Context ctx = getContext();
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return (
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_SCAN) ==
                PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
            );
        }
        return (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    private String resolvePermissionString() {
        if (hasBlePermissions()) return "granted";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PermissionState st = getPermissionState("bleModern");
            if (st == PermissionState.DENIED) return "denied";
            return "prompt";
        }
        PermissionState st = getPermissionState("bleLegacy");
        if (st == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    @PluginMethod
    public void checkAvailability(PluginCall call) {
        boolean supported = isHardwareSupported();
        boolean enabled = supported && isBluetoothEnabled();
        String perm = resolvePermissionString();
        JSObject res = new JSObject();
        res.put("supported", supported);
        res.put("bluetoothEnabled", enabled);
        res.put("permissionState", perm);
        if (!supported) {
            res.put("errorMessage", "当前设备不支持低功耗蓝牙");
        } else if (!enabled) {
            res.put("errorMessage", "请先开启手机蓝牙");
        }
        call.resolve(res);
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (hasBlePermissions()) {
            JSObject res = new JSObject();
            res.put("permissionState", "granted");
            call.resolve(res);
            return;
        }
        String alias = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? "bleModern" : "bleLegacy";
        requestPermissionForAlias(alias, call, "blePermissionCallback");
    }

    @PermissionCallback
    private void blePermissionCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("permissionState", hasBlePermissions() ? "granted" : "denied");
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startScan(PluginCall call) {
        if (!isHardwareSupported()) {
            call.reject("当前设备不支持低功耗蓝牙");
            return;
        }
        if (!hasBlePermissions()) {
            call.reject("请先授予蓝牙权限");
            return;
        }
        if (!isBluetoothEnabled()) {
            call.reject("请先开启手机蓝牙");
            return;
        }
        int timeoutMs = Math.max(3000, Math.min(30000, call.getInt("timeoutMs", 12000)));
        stopScanInternal();
        refreshAdapter();
        if (leScanner == null) {
            call.reject("蓝牙扫描器不可用");
            return;
        }
        try {
            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();
            leScanner.startScan(null, settings, scanCallback);
            isScanning = true;
            emitConnectionState(activeDeviceId, activeDeviceName, "scanning");
            mainHandler.removeCallbacks(stopScanTimeoutRunnable);
            mainHandler.postDelayed(stopScanTimeoutRunnable, timeoutMs);
            JSObject res = new JSObject();
            res.put("started", true);
            call.resolve(res);
        } catch (Exception e) {
            isScanning = false;
            call.reject("蓝牙扫描启动失败");
        }
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        stopScanInternal();
        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String deviceId = call.getString("deviceId");
        if (deviceId == null || deviceId.trim().isEmpty()) {
            call.reject("缺少设备地址");
            return;
        }
        if (!hasBlePermissions()) {
            call.reject("请先授予蓝牙权限");
            return;
        }
        if (!isBluetoothEnabled()) {
            call.reject("请先开启手机蓝牙");
            return;
        }
        stopScanInternal();
        connectToDevice(deviceId.trim(), null, call);
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        autoWatchEnabled = false;
        mainHandler.removeCallbacks(restartWatchRunnable);
        closeActiveGatt();
        isConnected = false;
        isConnecting = false;
        emitConnectionState(activeDeviceId, activeDeviceName, "disconnected");
        JSObject res = new JSObject();
        res.put("disconnected", true);
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void writeCharacteristic(PluginCall call) {
        if (activeGatt == null || !isConnected) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        String svcStr = call.getString("serviceUuid");
        String chStr = call.getString("characteristicUuid");
        JSArray arr = call.getArray("bytes");
        if (svcStr == null || chStr == null || arr == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        try {
            BluetoothGattService svc = activeGatt.getService(UUID.fromString(svcStr));
            if (svc == null) {
                call.resolve(new JSObject().put("ok", false));
                return;
            }
            BluetoothGattCharacteristic ch = svc.getCharacteristic(UUID.fromString(chStr));
            if (ch == null) {
                call.resolve(new JSObject().put("ok", false));
                return;
            }
            byte[] payload = new byte[arr.length()];
            for (int i = 0; i < arr.length(); i++) {
                payload[i] = (byte) (arr.getInt(i) & 0xff);
            }
            boolean ok;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                int writeType =
                    (ch.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                        ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                        : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
                ok = activeGatt.writeCharacteristic(ch, payload, writeType) == 0;
            } else {
                ok = writeCharacteristicLegacy(activeGatt, ch, payload);
            }
            call.resolve(new JSObject().put("ok", ok));
        } catch (Exception ignored) {
            call.resolve(new JSObject().put("ok", false));
        }
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("MissingPermission")
    private boolean writeCharacteristicLegacy(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic ch,
        byte[] payload
    ) {
        ch.setValue(payload);
        return gatt.writeCharacteristic(ch);
    }

    @PluginMethod
    public void startAutoWatch(PluginCall call) {
        watchDeviceId = call.getString("deviceId");
        watchDeviceName = call.getString("name");
        autoWatchEnabled = true;
        if (!hasBlePermissions() || !isBluetoothEnabled()) {
            JSObject res = new JSObject();
            res.put("watching", false);
            call.resolve(res);
            return;
        }
        if (!isConnected && !isConnecting && inForeground) {
            startAutoWatchScanInternal();
        }
        JSObject res = new JSObject();
        res.put("watching", true);
        call.resolve(res);
    }

    @PluginMethod
    public void stopAutoWatch(PluginCall call) {
        autoWatchEnabled = false;
        mainHandler.removeCallbacks(restartWatchRunnable);
        stopScanInternal();
        JSObject res = new JSObject();
        res.put("watching", false);
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    private void startAutoWatchScanInternal() {
        refreshAdapter();
        if (leScanner == null || !isBluetoothEnabled() || !hasBlePermissions()) return;
        stopScanInternal();
        try {
            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
                .build();
            leScanner.startScan(null, settings, scanCallback);
            isScanning = true;
            emitConnectionState(watchDeviceId, watchDeviceName, "watching");
        } catch (Exception ignored) {
            isScanning = false;
        }
    }

    @SuppressLint("MissingPermission")
    private void stopScanInternal() {
        mainHandler.removeCallbacks(stopScanTimeoutRunnable);
        if (!isScanning || leScanner == null) {
            isScanning = false;
            return;
        }
        try {
            leScanner.stopScan(scanCallback);
        } catch (Exception ignored) {
            // ignore
        }
        isScanning = false;
    }

    @SuppressLint("MissingPermission")
    private void connectToDevice(
        String deviceId,
        @Nullable String fallbackName,
        @Nullable PluginCall pendingCall
    ) {
        refreshAdapter();
        if (bluetoothAdapter == null) {
            if (pendingCall != null) pendingCall.reject("蓝牙不可用");
            return;
        }
        closeActiveGatt();
        try {
            BluetoothDevice device = bluetoothAdapter.getRemoteDevice(deviceId);
            activeDeviceId = deviceId;
            String devName = fallbackName;
            try {
                if (device.getName() != null && !device.getName().isEmpty()) {
                    devName = device.getName();
                }
            } catch (SecurityException ignored) {
                // ignore
            }
            activeDeviceName = devName;
            isConnecting = true;
            emitConnectionState(deviceId, devName, "connecting");
            activeGatt =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? device.connectGatt(getContext(), false, gattCallback, BluetoothDevice.TRANSPORT_LE)
                    : device.connectGatt(getContext(), false, gattCallback);
            if (pendingCall != null) {
                JSObject res = new JSObject();
                res.put("connected", true);
                if (devName != null) res.put("name", devName);
                pendingCall.resolve(res);
            }
        } catch (Exception e) {
            isConnecting = false;
            if (pendingCall != null) {
                pendingCall.reject("连接体脂秤失败");
            } else {
                scheduleAutoWatchRetry();
            }
        }
    }

    @SuppressLint("MissingPermission")
    private void drainSubscribeQueue(BluetoothGatt gatt) {
        if (isSubscribing) return;
        BluetoothGattCharacteristic next = subscribeQueue.poll();
        if (next == null) return;
        try {
            gatt.setCharacteristicNotification(next, true);
            BluetoothGattDescriptor cccd = next.getDescriptor(CCCD_UUID);
            if (cccd != null) {
                isSubscribing = true;
                byte[] val =
                    (next.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0
                        ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    int code = gatt.writeDescriptor(cccd, val);
                    if (code != 0) {
                        isSubscribing = false;
                        drainSubscribeQueue(gatt);
                    }
                } else {
                    boolean started = writeDescriptorLegacy(gatt, cccd, val);
                    if (!started) {
                        isSubscribing = false;
                        drainSubscribeQueue(gatt);
                    }
                }
            } else {
                drainSubscribeQueue(gatt);
            }
        } catch (Exception ignored) {
            isSubscribing = false;
            drainSubscribeQueue(gatt);
        }
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("MissingPermission")
    private boolean writeDescriptorLegacy(
        BluetoothGatt gatt,
        BluetoothGattDescriptor cccd,
        byte[] val
    ) {
        cccd.setValue(val);
        return gatt.writeDescriptor(cccd);
    }

    @SuppressLint("MissingPermission")
    private void closeActiveGatt() {
        if (activeGatt != null) {
            try {
                activeGatt.disconnect();
                activeGatt.close();
            } catch (Exception ignored) {
                // ignore
            }
            activeGatt = null;
        }
    }

    private void scheduleAutoWatchRetry() {
        if (!autoWatchEnabled || !inForeground) return;
        mainHandler.removeCallbacks(restartWatchRunnable);
        mainHandler.postDelayed(restartWatchRunnable, 4000L);
    }

    private boolean matchesWatchTarget(String address, @Nullable String name) {
        if (watchDeviceId != null && !watchDeviceId.isEmpty() && watchDeviceId.equalsIgnoreCase(address)) {
            return true;
        }
        if (
            watchDeviceName != null &&
            !watchDeviceName.isEmpty() &&
            name != null &&
            name.equalsIgnoreCase(watchDeviceName)
        ) {
            return true;
        }
        return false;
    }

    private void emitCharacteristicValue(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic ch,
        byte[] raw
    ) {
        JSArray byteArr = new JSArray();
        StringBuilder hex = new StringBuilder();
        for (int i = 0; i < raw.length; i++) {
            int b = raw[i] & 0xff;
            byteArr.put(b);
            if (i > 0) hex.append(' ');
            hex.append(String.format(Locale.US, "%02x", b));
        }
        JSObject payload = new JSObject();
        payload.put("deviceId", gatt.getDevice() != null ? gatt.getDevice().getAddress() : "");
        payload.put(
            "serviceUuid",
            ch.getService() != null ? ch.getService().getUuid().toString().toLowerCase(Locale.US) : ""
        );
        payload.put("characteristicUuid", ch.getUuid().toString().toLowerCase(Locale.US));
        payload.put("bytes", byteArr);
        payload.put("rawHex", hex.toString());
        notifyListeners("characteristicValue", payload);
    }

    private void emitConnectionState(@Nullable String deviceId, @Nullable String deviceName, String state) {
        JSObject payload = new JSObject();
        if (deviceId != null) payload.put("deviceId", deviceId);
        if (deviceName != null) payload.put("deviceName", deviceName);
        payload.put("state", state);
        notifyListeners("connectionState", payload);
    }

    private void emitBleError(String message) {
        JSObject payload = new JSObject();
        payload.put("message", message);
        notifyListeners("bleError", payload);
    }

    private static String uuidShort16(@Nullable UUID uuid) {
        if (uuid == null) return "";
        String full = uuid.toString().toLowerCase(Locale.US);
        if (full.length() == 36 && full.startsWith("0000") && full.endsWith("-0000-1000-8000-00805f9b34fb")) {
            return full.substring(4, 8);
        }
        return full;
    }
}
