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
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.util.SparseArray;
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
import java.util.Map;
import java.util.Queue;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capacitor 原生蓝牙体脂秤插件（Android）：
 * - 仅上报疑似体脂秤或已绑定目标设备，并透传 serviceData / manufacturerData；
 * - 订阅除系统通用服务（1800/1801/180a/180f）外的全部 notify/indicate 特征并触发 servicesReady；
 * - 统一主线程串行 GATT 操作队列（descriptor 与 characteristic 写入），避免并发丢帧；
 * - 支持跨服务按 characteristicUuid 查找写入，兼容 AFU-BH-TZ-B1 等私有服务架构。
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
    private static final Set<String> IGNORED_GENERIC_SERVICES_16 = new HashSet<>(
        Arrays.asList("1800", "1801", "180a", "180f")
    );
    private static final Set<String> STRICT_SCALE_SERVICES_16 = new HashSet<>(
        Arrays.asList("fc50", "ffb0", "181d", "181b")
    );
    private static final Pattern SCALE_NAME_PATTERN = Pattern.compile(
        "(?i)(^afu[-_\\s]?|afu-bh-tz|afu-wl-tz|蚂蚁阿福|阿福体脂秤|boohee|薄荷|mi[\\s_-]?scale|mibfs|mibcs|xmtzc|xiaomi.*scale|小米体脂秤|小米体重秤|huawei.*scale|ch18|ah100|hem-b19|华为体脂秤|honor.*scale|lnd-b19|荣耀体脂秤|yunmai|云麦|welland|icomon|fitdays|沃莱|qn-scale|yolanda|轻牛|云康宝|picooc|有品|keep.*scale|keep.*s[123]|keep体脂秤|lifesense|transtek|乐心|senssun|if_b[27]|香山|omron|hbf-|hn-290|欧姆龙|renpho|es-26|es-cs20|es-br|chipsea|okok|cs-?scale|bf-?\\d{3}|芯海|体脂秤|体重秤|smart[\\s_-]?scale|body[\\s_-]?fat|weight[\\s_-]?scale|electronic[\\s_-]?scale|bluetooth[\\s_-]?scale|health[\\s_-]?scale)"
    );
    private static final long GATT_OP_TIMEOUT_MS = 5000L;

    private static final class GattOp {
        enum Kind { WRITE_DESCRIPTOR, WRITE_CHARACTERISTIC }
        final Kind kind;
        @Nullable final BluetoothGattDescriptor descriptor;
        @Nullable final BluetoothGattCharacteristic characteristic;
        final byte[] value;
        @Nullable final Runnable onComplete;
        @Nullable final PluginCall call;

        GattOp(
            Kind kind,
            @Nullable BluetoothGattDescriptor descriptor,
            @Nullable BluetoothGattCharacteristic characteristic,
            byte[] value,
            @Nullable Runnable onComplete,
            @Nullable PluginCall call
        ) {
            this.kind = kind;
            this.descriptor = descriptor;
            this.characteristic = characteristic;
            this.value = value;
            this.onComplete = onComplete;
            this.call = call;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Queue<GattOp> gattOpQueue = new ArrayDeque<>();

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
    private boolean isManualScan = false;
    private boolean isOpInFlight = false;
    @Nullable
    private GattOp inFlightOp = null;
    private boolean autoWatchEnabled = false;
    @Nullable
    private String watchDeviceId = null;
    @Nullable
    private String watchDeviceName = null;
    private boolean inForeground = true;
    private boolean isConnecting = false;
    private boolean isConnected = false;

    private final Runnable stopScanTimeoutRunnable = () -> {
        boolean wasManual = isManualScan;
        stopScanInternal();
        if (wasManual && autoWatchEnabled && inForeground && !isConnected && !isConnecting) {
            startAutoWatchScanInternal();
        }
    };
    private final Runnable gattOpTimeoutRunnable = this::handleInFlightOpTimeout;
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
            ScanRecord record = result.getScanRecord();
            if ((name == null || name.isEmpty()) && record != null) {
                name = record.getDeviceName();
            }

            List<String> serviceUuids = new ArrayList<>();
            List<String> serviceDataKeys = new ArrayList<>();
            JSObject serviceDataJson = new JSObject();
            JSObject manufacturerDataJson = new JSObject();

            if (record != null) {
                if (record.getServiceUuids() != null) {
                    for (ParcelUuid pu : record.getServiceUuids()) {
                        if (pu != null && pu.getUuid() != null) {
                            serviceUuids.add(pu.getUuid().toString().toLowerCase(Locale.US));
                        }
                    }
                }
                Map<ParcelUuid, byte[]> sData = record.getServiceData();
                if (sData != null) {
                    for (Map.Entry<ParcelUuid, byte[]> entry : sData.entrySet()) {
                        if (entry.getKey() == null || entry.getKey().getUuid() == null || entry.getValue() == null) {
                            continue;
                        }
                        String fullUuid = entry.getKey().getUuid().toString().toLowerCase(Locale.US);
                        serviceDataKeys.add(fullUuid);
                        serviceDataJson.put(fullUuid, toByteArrayJson(entry.getValue()));
                    }
                }
                SparseArray<byte[]> mData = record.getManufacturerSpecificData();
                if (mData != null) {
                    for (int i = 0; i < mData.size(); i++) {
                        int key = mData.keyAt(i);
                        byte[] val = mData.valueAt(i);
                        if (val != null) {
                            manufacturerDataJson.put(String.format(Locale.US, "%04x", key & 0xffff), toByteArrayJson(val));
                        }
                    }
                }
            }

            final String finalName = name;
            final int rssi = result.getRssi();
            final boolean isWatchTarget = matchesWatchTarget(address, finalName);
            final boolean isScale = isLikelyScaleAdvertisement(finalName, serviceUuids, serviceDataKeys);

            if (!isWatchTarget && !isScale) {
                return;
            }

            mainHandler.post(() -> {
                JSObject payload = new JSObject();
                payload.put("deviceId", address);
                if (finalName != null && !finalName.isEmpty()) payload.put("name", finalName);
                payload.put("rssi", rssi);
                JSArray uuidArr = new JSArray();
                for (String u : serviceUuids) uuidArr.put(u);
                payload.put("serviceUuids", uuidArr);
                if (serviceDataJson.length() > 0) {
                    payload.put("serviceData", serviceDataJson);
                }
                if (manufacturerDataJson.length() > 0) {
                    payload.put("manufacturerData", manufacturerDataJson);
                }
                notifyListeners("deviceDiscovered", payload);

                if (autoWatchEnabled && !isConnected && !isConnecting && !isManualScan && isWatchTarget) {
                    stopScanInternal();
                    connectToDevice(address, finalName, null);
                }
            });
        }

        @Override
        public void onScanFailed(int errorCode) {
            mainHandler.post(() -> {
                isScanning = false;
                isManualScan = false;
                emitBleError("蓝牙扫描失败（错误码 " + errorCode + "）");
            });
        }
    };

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(@NonNull BluetoothGatt gatt, int status, int newState) {
            mainHandler.post(() -> {
                if (activeGatt != null && gatt != activeGatt) {
                    return;
                }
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
                    clearGattQueue();
                    closeActiveGatt();
                    emitConnectionState(id, name, "disconnected");
                    scheduleAutoWatchRetry(4000L);
                }
            });
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(@NonNull BluetoothGatt gatt, int status) {
            mainHandler.post(() -> {
                if (activeGatt != gatt) return;
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    emitBleError("体脂秤服务发现失败");
                    return;
                }
                clearGattQueue();

                List<String> serviceUuidList = new ArrayList<>();
                List<String> charUuidList = new ArrayList<>();
                List<String> writableUuidList = new ArrayList<>();
                List<BluetoothGattCharacteristic> toSubscribe = new ArrayList<>();

                for (BluetoothGattService svc : gatt.getServices()) {
                    String svcFull = svc.getUuid().toString().toLowerCase(Locale.US);
                    String svc16 = uuidShort16(svc.getUuid());
                    serviceUuidList.add(svcFull);
                    boolean skipGeneric = IGNORED_GENERIC_SERVICES_16.contains(svc16);
                    for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
                        String chFull = ch.getUuid().toString().toLowerCase(Locale.US);
                        charUuidList.add(chFull);
                        int props = ch.getProperties();
                        boolean canWrite =
                            (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                            (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0;
                        if (canWrite && !skipGeneric) {
                            writableUuidList.add(chFull);
                        }
                        if (skipGeneric) continue;
                        boolean canNotify =
                            (props & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ||
                            (props & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0;
                        if (canNotify) {
                            toSubscribe.add(ch);
                        }
                    }
                }

                final Runnable emitReady = () -> emitServicesReady(
                    activeDeviceId,
                    activeDeviceName,
                    serviceUuidList,
                    charUuidList,
                    writableUuidList
                );

                int queuedCount = 0;
                for (BluetoothGattCharacteristic ch : toSubscribe) {
                    try {
                        gatt.setCharacteristicNotification(ch, true);
                        BluetoothGattDescriptor cccd = ch.getDescriptor(CCCD_UUID);
                        if (cccd != null) {
                            int props = ch.getProperties();
                            byte[] val =
                                (props & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0
                                    ? BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                                    : BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
                            queuedCount++;
                            gattOpQueue.offer(new GattOp(GattOp.Kind.WRITE_DESCRIPTOR, cccd, ch, val, null, null));
                        }
                    } catch (Exception ignored) {
                        // ignore individual non-subscribable characteristic
                    }
                }

                if (queuedCount == 0) {
                    emitReady.run();
                } else {
                    // 在全部订阅入队后追加一条哨兵回调
                    final int[] remaining = new int[] { queuedCount };
                    List<GattOp> wrapped = new ArrayList<>(gattOpQueue);
                    gattOpQueue.clear();
                    for (GattOp op : wrapped) {
                        gattOpQueue.offer(new GattOp(
                            op.kind,
                            op.descriptor,
                            op.characteristic,
                            op.value,
                            () -> {
                                remaining[0]--;
                                if (remaining[0] <= 0) {
                                    emitReady.run();
                                }
                            },
                            null
                        ));
                    }
                    drainGattQueue(gatt);
                }
            });
        }

        @Override
        public void onDescriptorWrite(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattDescriptor descriptor,
            int status
        ) {
            mainHandler.post(() -> completeInFlightOp(gatt, true));
        }

        @Override
        public void onCharacteristicWrite(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic,
            int status
        ) {
            mainHandler.post(() -> completeInFlightOp(gatt, status == BluetoothGatt.GATT_SUCCESS));
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic
        ) {
            byte[] val = characteristic.getValue();
            if (val != null && val.length > 0) {
                byte[] copy = val.clone();
                mainHandler.post(() -> emitCharacteristicValue(gatt, characteristic, copy));
            }
        }

        @Override
        public void onCharacteristicChanged(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic,
            @NonNull byte[] value
        ) {
            if (value.length > 0) {
                byte[] copy = value.clone();
                mainHandler.post(() -> emitCharacteristicValue(gatt, characteristic, copy));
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
        Context ctx = getContext();
        if (ctx != null) {
            BleScaleBackgroundService.setForegroundUiActive(ctx, true);
            if (
                autoWatchEnabled &&
                BleScaleBackgroundLedger.isWatchEnabled(ctx) &&
                BleScaleBackgroundService.hasBlePermissions(ctx) &&
                !BleScaleBackgroundService.isRunning()
            ) {
                BleScaleBackgroundService.startServiceSafely(
                    ctx,
                    BleScaleBackgroundService.ACTION_STANDBY
                );
            }
        }
        refreshAdapter();
        if (autoWatchEnabled && !isConnected && !isConnecting && !isManualScan && hasBlePermissions()) {
            startAutoWatchScanInternal();
        }
    }

    @Override
    protected void handleOnPause() {
        inForeground = false;
        stopScanInternal();
        clearGattQueue();
        closeActiveGatt();
        isConnected = false;
        isConnecting = false;
        Context ctx = getContext();
        if (ctx != null) {
            BleScaleBackgroundService.setForegroundUiActive(ctx, false);
        }
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        stopScanInternal();
        clearGattQueue();
        closeActiveGatt();
        isConnected = false;
        isConnecting = false;
        Context ctx = getContext();
        if (ctx != null && BleScaleBackgroundLedger.isWatchEnabled(ctx)) {
            BleScaleBackgroundService.setForegroundUiActive(ctx, false);
        }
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
            isManualScan = true;
            emitConnectionState(activeDeviceId, activeDeviceName, "scanning");
            mainHandler.removeCallbacks(stopScanTimeoutRunnable);
            mainHandler.postDelayed(stopScanTimeoutRunnable, timeoutMs);
            JSObject res = new JSObject();
            res.put("started", true);
            call.resolve(res);
        } catch (Exception e) {
            isScanning = false;
            isManualScan = false;
            call.reject("蓝牙扫描启动失败");
        }
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        boolean wasManual = isManualScan;
        stopScanInternal();
        if (wasManual && autoWatchEnabled && inForeground && !isConnected && !isConnecting) {
            startAutoWatchScanInternal();
        }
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
        // 断开当前连接但不永久关闭 autoWatchEnabled；延迟 8 秒恢复守候以确保下次上秤仍可自动连接
        mainHandler.removeCallbacks(restartWatchRunnable);
        clearGattQueue();
        closeActiveGatt();
        isConnected = false;
        isConnecting = false;
        emitConnectionState(activeDeviceId, activeDeviceName, "disconnected");
        if (autoWatchEnabled && inForeground) {
            scheduleAutoWatchRetry(8000L);
        }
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
        if (chStr == null || chStr.trim().isEmpty() || arr == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        try {
            BluetoothGattCharacteristic target = findCharacteristic(activeGatt, svcStr, chStr);
            if (target == null) {
                call.resolve(new JSObject().put("ok", false));
                return;
            }
            byte[] payload = new byte[arr.length()];
            for (int i = 0; i < arr.length(); i++) {
                payload[i] = (byte) (arr.getInt(i) & 0xff);
            }
            final BluetoothGatt gattRef = activeGatt;
            mainHandler.post(() -> {
                gattOpQueue.offer(new GattOp(GattOp.Kind.WRITE_CHARACTERISTIC, null, target, payload, null, call));
                drainGattQueue(gattRef);
            });
        } catch (Exception ignored) {
            call.resolve(new JSObject().put("ok", false));
        }
    }

    @Nullable
    private BluetoothGattCharacteristic findCharacteristic(
        BluetoothGatt gatt,
        @Nullable String svcStr,
        String chStr
    ) {
        UUID chUuid = UUID.fromString(chStr.trim());
        String chShort = uuidShort16(chUuid);
        if (svcStr != null && !svcStr.trim().isEmpty()) {
            try {
                UUID svcUuid = UUID.fromString(svcStr.trim());
                BluetoothGattService svc = gatt.getService(svcUuid);
                if (svc != null) {
                    BluetoothGattCharacteristic direct = svc.getCharacteristic(chUuid);
                    if (direct != null) return direct;
                    for (BluetoothGattCharacteristic c : svc.getCharacteristics()) {
                        if (uuidShort16(c.getUuid()).equals(chShort)) return c;
                    }
                }
            } catch (IllegalArgumentException ignored) {
                // fall through to global scan
            }
        }
        for (BluetoothGattService svc : gatt.getServices()) {
            for (BluetoothGattCharacteristic c : svc.getCharacteristics()) {
                if (c.getUuid().equals(chUuid) || uuidShort16(c.getUuid()).equals(chShort)) {
                    return c;
                }
            }
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("MissingPermission")
    private boolean writeCharacteristicLegacy(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic ch,
        byte[] payload,
        int writeType
    ) {
        ch.setWriteType(writeType);
        ch.setValue(payload);
        return gatt.writeCharacteristic(ch);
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
    private void drainGattQueue(BluetoothGatt gatt) {
        if (isOpInFlight || activeGatt != gatt) return;
        GattOp op = gattOpQueue.poll();
        if (op == null) return;

        boolean started = false;
        try {
            if (op.kind == GattOp.Kind.WRITE_DESCRIPTOR && op.descriptor != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    started = gatt.writeDescriptor(op.descriptor, op.value) == 0;
                } else {
                    started = writeDescriptorLegacy(gatt, op.descriptor, op.value);
                }
            } else if (op.kind == GattOp.Kind.WRITE_CHARACTERISTIC && op.characteristic != null) {
                int props = op.characteristic.getProperties();
                int writeType =
                    (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0
                        ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                        : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    started = gatt.writeCharacteristic(op.characteristic, op.value, writeType) == 0;
                } else {
                    started = writeCharacteristicLegacy(gatt, op.characteristic, op.value, writeType);
                }
            }
        } catch (Exception ignored) {
            started = false;
        }

        if (started) {
            isOpInFlight = true;
            inFlightOp = op;
            mainHandler.removeCallbacks(gattOpTimeoutRunnable);
            mainHandler.postDelayed(gattOpTimeoutRunnable, GATT_OP_TIMEOUT_MS);
        } else {
            finishOp(op, false);
            drainGattQueue(gatt);
        }
    }

    private void completeInFlightOp(BluetoothGatt gatt, boolean ok) {
        if (activeGatt != gatt) return;
        mainHandler.removeCallbacks(gattOpTimeoutRunnable);
        GattOp op = inFlightOp;
        inFlightOp = null;
        isOpInFlight = false;
        if (op != null) {
            finishOp(op, ok);
        }
        drainGattQueue(gatt);
    }

    private void handleInFlightOpTimeout() {
        GattOp op = inFlightOp;
        inFlightOp = null;
        isOpInFlight = false;
        if (op != null) {
            finishOp(op, false);
        }
        if (activeGatt != null) {
            drainGattQueue(activeGatt);
        }
    }

    private void finishOp(GattOp op, boolean ok) {
        if (op.call != null) {
            try {
                op.call.resolve(new JSObject().put("ok", ok));
            } catch (Exception ignored) {
                // ignore
            }
        }
        if (op.onComplete != null) {
            op.onComplete.run();
        }
    }

    private void clearGattQueue() {
        mainHandler.removeCallbacks(gattOpTimeoutRunnable);
        isOpInFlight = false;
        if (inFlightOp != null) {
            if (inFlightOp.call != null) {
                try {
                    inFlightOp.call.resolve(new JSObject().put("ok", false));
                } catch (Exception ignored) {
                    // ignore
                }
            }
            inFlightOp = null;
        }
        GattOp next;
        while ((next = gattOpQueue.poll()) != null) {
            if (next.call != null) {
                try {
                    next.call.resolve(new JSObject().put("ok", false));
                } catch (Exception ignored) {
                    // ignore
                }
            }
        }
    }

    @PluginMethod
    public void startAutoWatch(PluginCall call) {
        watchDeviceId = call.getString("deviceId");
        watchDeviceName = call.getString("name");
        int age = call.getInt("age", 28);
        String gender = call.getString("gender", "male");
        boolean isMale = !"female".equalsIgnoreCase(gender);
        double targetKgRaw = call.getDouble("targetKg", 65.0);
        float targetKg = targetKgRaw > 10.0 ? (float) targetKgRaw : 65f;
        autoWatchEnabled = true;

        Context ctx = getContext();
        if (ctx != null) {
            BleScaleBackgroundLedger.saveWatchConfig(
                ctx,
                watchDeviceId,
                watchDeviceName,
                age,
                isMale,
                targetKg
            );
            BleScaleBackgroundService.setForegroundUiActive(ctx, inForeground);
            if (hasBlePermissions() && inForeground) {
                BleScaleBackgroundService.startServiceSafely(
                    ctx,
                    BleScaleBackgroundService.ACTION_STANDBY
                );
            }
        }

        if (!hasBlePermissions() || !isBluetoothEnabled()) {
            JSObject res = new JSObject();
            res.put("watching", false);
            call.resolve(res);
            return;
        }
        if (!isConnected && !isConnecting && !isManualScan && inForeground) {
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
        if (!isManualScan) {
            stopScanInternal();
        }
        Context ctx = getContext();
        if (ctx != null) {
            BleScaleBackgroundLedger.clearWatchConfig(ctx);
            BleScaleBackgroundService.stopServiceSafely(ctx);
        }
        JSObject res = new JSObject();
        res.put("watching", false);
        call.resolve(res);
    }

    @PluginMethod
    public void drainBackgroundEvents(PluginCall call) {
        JSArray out = new JSArray();
        Context ctx = getContext();
        if (ctx != null) {
            JSONArray rawArr = BleScaleBackgroundLedger.drainEvents(ctx);
            for (int i = 0; i < rawArr.length(); i++) {
                JSONObject obj = rawArr.optJSONObject(i);
                if (obj == null) continue;
                try {
                    out.put(JSObject.fromJSONObject(obj));
                } catch (Exception ignored) {
                    // ignore malformed entry
                }
            }
        }
        JSObject res = new JSObject();
        res.put("events", out);
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    private void startAutoWatchScanInternal() {
        refreshAdapter();
        if (leScanner == null || !isBluetoothEnabled() || !hasBlePermissions()) return;
        stopScanInternal();
        try {
            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_BALANCED)
                .build();
            leScanner.startScan(null, settings, scanCallback);
            isScanning = true;
            isManualScan = false;
            emitConnectionState(watchDeviceId, watchDeviceName, "watching");
        } catch (Exception ignored) {
            isScanning = false;
            isManualScan = false;
        }
    }

    @SuppressLint("MissingPermission")
    private void stopScanInternal() {
        mainHandler.removeCallbacks(stopScanTimeoutRunnable);
        isManualScan = false;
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
        clearGattQueue();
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
                scheduleAutoWatchRetry(4000L);
            }
        }
    }

    @SuppressLint("MissingPermission")
    private void closeActiveGatt() {
        if (activeGatt != null) {
            BluetoothGatt old = activeGatt;
            activeGatt = null;
            try {
                old.disconnect();
                old.close();
            } catch (Exception ignored) {
                // ignore
            }
        }
    }

    private void scheduleAutoWatchRetry(long delayMs) {
        if (!autoWatchEnabled || !inForeground) return;
        mainHandler.removeCallbacks(restartWatchRunnable);
        mainHandler.postDelayed(restartWatchRunnable, delayMs);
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

    private static boolean isLikelyScaleAdvertisement(
        @Nullable String name,
        List<String> serviceUuids,
        List<String> serviceDataKeys
    ) {
        if (name != null && !name.trim().isEmpty() && SCALE_NAME_PATTERN.matcher(name.trim()).find()) {
            return true;
        }
        for (String u : serviceUuids) {
            if (STRICT_SCALE_SERVICES_16.contains(uuidShort16Str(u))) {
                return true;
            }
        }
        for (String k : serviceDataKeys) {
            if (STRICT_SCALE_SERVICES_16.contains(uuidShort16Str(k))) {
                return true;
            }
        }
        return false;
    }

    private static JSArray toByteArrayJson(byte[] bytes) {
        JSArray arr = new JSArray();
        for (byte b : bytes) {
            arr.put(b & 0xff);
        }
        return arr;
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

    private void emitServicesReady(
        @Nullable String deviceId,
        @Nullable String deviceName,
        List<String> serviceUuids,
        List<String> characteristicUuids,
        List<String> writableCharacteristicUuids
    ) {
        JSObject payload = new JSObject();
        if (deviceId != null) payload.put("deviceId", deviceId);
        if (deviceName != null) payload.put("deviceName", deviceName);
        JSArray svcArr = new JSArray();
        for (String u : serviceUuids) svcArr.put(u);
        JSArray chArr = new JSArray();
        for (String u : characteristicUuids) chArr.put(u);
        JSArray wArr = new JSArray();
        for (String u : writableCharacteristicUuids) wArr.put(u);
        payload.put("serviceUuids", svcArr);
        payload.put("characteristicUuids", chArr);
        payload.put("writableCharacteristicUuids", wArr);
        notifyListeners("servicesReady", payload);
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
        return uuidShort16Str(uuid.toString());
    }

    private static String uuidShort16Str(@Nullable String raw) {
        if (raw == null) return "";
        String full = raw.toLowerCase(Locale.US);
        if (full.length() == 36 && full.startsWith("0000") && full.endsWith("-0000-1000-8000-00805f9b34fb")) {
            return full.substring(4, 8);
        }
        return full;
    }
}
