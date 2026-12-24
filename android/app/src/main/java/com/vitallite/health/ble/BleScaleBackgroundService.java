package com.vitallite.health.ble;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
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
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.ParcelUuid;
import android.os.SystemClock;
import android.util.SparseArray;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import com.vitallite.health.MainActivity;
import com.vitallite.health.R;
import java.lang.ref.WeakReference;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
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
 * Android 蓝牙体脂秤后台守护前台服务：
 * - 前台 UI 可见时保持 STANDBY（停扫并让出独家 GATT 控制权给 BleScalePlugin）；
 * - 退出应用或退到后台后自动切换至硬件 ScanFilter 过滤的低功耗监听，
 *   兼容广播型体脂秤与 GATT 握手型（AFU-BH-TZ-B1 / Welland / 小米时间同步）；
 * - 捕获的原始报文连同真实时间戳落盘至 BleScaleBackgroundLedger，下次打开应用自动回放归档。
 */
public class BleScaleBackgroundService extends Service {

    public static final String ACTION_STANDBY = "com.vitallite.health.ble.ACTION_STANDBY";
    public static final String ACTION_WATCH = "com.vitallite.health.ble.ACTION_WATCH";
    public static final String ACTION_STOP = "com.vitallite.health.ble.ACTION_STOP";

    private static final String CHANNEL_ID = "vitallite_ble_scale_channel";
    private static final int NOTIFICATION_ID = 4209;
    private static final int DIRECT_FGS_RESTART_REQ_CODE = 4210;
    private static final long GATT_OP_TIMEOUT_MS = 5000L;
    private static final long AFU_IDLE_COMMIT_MS = 2000L;

    private static final UUID CCCD_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final String AFU_B1_WRITE_UUID = "af000002-9f2d-4c8a-8d6f-6a7b45f90000";
    private static final String WELLAND_WRITE_UUID = "0000ffb1-0000-1000-8000-00805f9b34fb";
    private static final String CURRENT_TIME_UUID = "00002a2b-0000-1000-8000-00805f9b34fb";
    private static final Set<String> IGNORED_GENERIC_SERVICES_16 = new HashSet<>(
        Arrays.asList("1800", "1801", "180a", "180f")
    );
    private static final Pattern AFU_B1_NAME_PATTERN = Pattern.compile("(?i)afu-bh-tz");

    private static final class GattOp {
        enum Kind { WRITE_DESCRIPTOR, WRITE_CHARACTERISTIC }
        final Kind kind;
        @Nullable final BluetoothGattDescriptor descriptor;
        @Nullable final BluetoothGattCharacteristic characteristic;
        final byte[] value;
        @Nullable final Runnable onComplete;

        GattOp(
            Kind kind,
            @Nullable BluetoothGattDescriptor descriptor,
            @Nullable BluetoothGattCharacteristic characteristic,
            byte[] value,
            @Nullable Runnable onComplete
        ) {
            this.kind = kind;
            this.descriptor = descriptor;
            this.characteristic = characteristic;
            this.value = value;
            this.onComplete = onComplete;
        }
    }

    private static volatile boolean sRunning = false;
    private static volatile boolean sForegroundUiActive = false;
    private static volatile WeakReference<BleScaleBackgroundService> sInstance =
        new WeakReference<>(null);

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Queue<GattOp> gattOpQueue = new ArrayDeque<>();

    @Nullable private BluetoothAdapter bluetoothAdapter;
    @Nullable private BluetoothLeScanner leScanner;
    @Nullable private BluetoothGatt activeGatt;
    @Nullable private String activeDeviceId;
    @Nullable private String activeDeviceName;

    private boolean isScanning = false;
    private boolean isConnecting = false;
    private boolean isConnected = false;
    private boolean isOpInFlight = false;
    private boolean btReceiverRegistered = false;
    private boolean explicitlyStopped = false;
    private boolean isAfuB1Active = false;
    private boolean afuLocked = false;

    private final Runnable gattOpTimeoutRunnable = () -> {
        isOpInFlight = false;
        Runnable done = pendingComplete;
        pendingComplete = null;
        if (done != null) {
            done.run();
        }
        if (activeGatt != null) {
            drainGattQueue(activeGatt);
        }
    };

    private final Runnable resumeScanRunnable = () -> {
        if (!sForegroundUiActive && !isConnected && !isConnecting && BleScaleBackgroundLedger.isWatchEnabled(this)) {
            startFilteredScanInternal();
        }
    };

    private final Runnable afuCommitRunnable = () -> {
        if (!isConnected || activeGatt == null || !isAfuB1Active) return;
        afuLocked = false;
        long epochSec = System.currentTimeMillis() / 1000L;
        enqueueAfuWrite(activeGatt, buildAfuB1TimeSync(epochSec));
        enqueueAfuWrite(activeGatt, buildAfuB1SyncFirst());
        enqueueAfuWrite(activeGatt, buildAfuB1SyncSecond());
        enqueueAfuWrite(activeGatt, buildAfuB1Profile(0x4b, 0xb6, epochSec));
        enqueueAfuWrite(activeGatt, buildAfuB1Profile(0x5b, 0xd9, epochSec));
        enqueueAfuWrite(activeGatt, buildAfuB1ChunkRequest());
    };

    private final BroadcastReceiver btStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !BluetoothAdapter.ACTION_STATE_CHANGED.equals(intent.getAction())) {
                return;
            }
            int state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR);
            if (state == BluetoothAdapter.STATE_ON) {
                if (!sForegroundUiActive && BleScaleBackgroundLedger.isWatchEnabled(BleScaleBackgroundService.this)) {
                    startFilteredScanInternal();
                }
            } else if (state == BluetoothAdapter.STATE_OFF || state == BluetoothAdapter.STATE_TURNING_OFF) {
                stopScanInternal();
                clearGattQueue();
                closeActiveGatt();
                isConnecting = false;
                isConnected = false;
            }
        }
    };

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, @NonNull ScanResult result) {
            if (sForegroundUiActive || !BleScaleBackgroundLedger.isWatchEnabled(BleScaleBackgroundService.this)) {
                return;
            }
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
            if (!matchesWatchTarget(address, name)) return;

            if (record != null) {
                persistAdvertisementEvent(address, name, result.getRssi(), record);
            }

            final String finalName = name;
            mainHandler.post(() -> {
                if (!sForegroundUiActive && !isConnected && !isConnecting) {
                    stopScanInternal();
                    connectGattInternal(address, finalName);
                }
            });
        }

        @Override
        public void onScanFailed(int errorCode) {
            mainHandler.post(() -> {
                isScanning = false;
                scheduleScanResume(5000L);
            });
        }
    };

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(@NonNull BluetoothGatt gatt, int status, int newState) {
            mainHandler.post(() -> {
                if (activeGatt != null && gatt != activeGatt) return;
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
                    if (sForegroundUiActive) {
                        clearGattQueue();
                        closeActiveGatt();
                        isConnecting = false;
                        isConnected = false;
                        return;
                    }
                    isConnecting = false;
                    isConnected = true;
                    activeDeviceId = id;
                    activeDeviceName = name;
                    try {
                        gatt.discoverServices();
                    } catch (SecurityException ignored) {
                        // ignore
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    persistDisconnectEvent(id, name);
                    mainHandler.removeCallbacks(afuCommitRunnable);
                    isAfuB1Active = false;
                    afuLocked = false;
                    isConnecting = false;
                    isConnected = false;
                    clearGattQueue();
                    closeActiveGatt();
                    scheduleScanResume(3000L);
                }
            });
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(@NonNull BluetoothGatt gatt, int status) {
            mainHandler.post(() -> {
                if (activeGatt != gatt || status != BluetoothGatt.GATT_SUCCESS || sForegroundUiActive) {
                    return;
                }
                clearGattQueue();

                List<String> serviceUuids = new ArrayList<>();
                List<String> writableUuids = new ArrayList<>();
                List<BluetoothGattCharacteristic> toSubscribe = new ArrayList<>();

                for (BluetoothGattService svc : gatt.getServices()) {
                    String svcFull = svc.getUuid().toString().toLowerCase(Locale.US);
                    String svc16 = uuidShort16(svc.getUuid());
                    serviceUuids.add(svcFull);
                    boolean skipGeneric = IGNORED_GENERIC_SERVICES_16.contains(svc16);
                    for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
                        String chFull = ch.getUuid().toString().toLowerCase(Locale.US);
                        int props = ch.getProperties();
                        boolean canWrite =
                            (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                            (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0;
                        if (canWrite && !skipGeneric) {
                            writableUuids.add(chFull);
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

                final Runnable onReady = () -> sendProtocolHandshake(gatt, activeDeviceName, serviceUuids, writableUuids);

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
                            gattOpQueue.offer(new GattOp(GattOp.Kind.WRITE_DESCRIPTOR, cccd, ch, val, null));
                        }
                    } catch (Exception ignored) {
                        // ignore
                    }
                }

                if (queuedCount == 0) {
                    onReady.run();
                } else {
                    final int[] remaining = new int[] { queuedCount };
                    List<GattOp> wrapped = new ArrayList<>(gattOpQueue);
                    gattOpQueue.clear();
                    for (GattOp op : wrapped) {
                        gattOpQueue.offer(
                            new GattOp(
                                op.kind,
                                op.descriptor,
                                op.characteristic,
                                op.value,
                                () -> {
                                    remaining[0]--;
                                    if (remaining[0] <= 0) {
                                        onReady.run();
                                    }
                                }
                            )
                        );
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
            mainHandler.post(() -> completeInFlightOp(gatt));
        }

        @Override
        public void onCharacteristicWrite(
            @NonNull BluetoothGatt gatt,
            @NonNull BluetoothGattCharacteristic characteristic,
            int status
        ) {
            mainHandler.post(() -> completeInFlightOp(gatt));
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
                mainHandler.post(() -> handleCharacteristicPayload(gatt, characteristic, copy));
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
                mainHandler.post(() -> handleCharacteristicPayload(gatt, characteristic, copy));
            }
        }
    };

    public static boolean isRunning() {
        return sRunning;
    }

    public static boolean hasBlePermissions(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return (
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) ==
                PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
            );
        }
        return (
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    public static boolean startServiceSafely(Context context, String action) {
        Context appCtx = context.getApplicationContext();
        if (!BleScaleBackgroundLedger.isWatchEnabled(appCtx) || !hasBlePermissions(appCtx)) {
            return false;
        }
        Intent intent = new Intent(appCtx, BleScaleBackgroundService.class);
        intent.setAction(action);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(appCtx, intent);
            } else {
                appCtx.startService(intent);
            }
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void stopServiceSafely(Context context) {
        Context appCtx = context.getApplicationContext();
        try {
            Intent intent = new Intent(appCtx, BleScaleBackgroundService.class);
            intent.setAction(ACTION_STOP);
            appCtx.stopService(intent);
        } catch (Throwable ignored) {
            // ignore
        }
        sRunning = false;
    }

    public static void setForegroundUiActive(Context context, boolean active) {
        sForegroundUiActive = active;
        BleScaleBackgroundService svc = sInstance.get();
        if (active) {
            if (svc != null) {
                svc.mainHandler.post(svc::pauseBackgroundBle);
            }
            return;
        }
        Context appCtx = context.getApplicationContext();
        if (!BleScaleBackgroundLedger.isWatchEnabled(appCtx) || !hasBlePermissions(appCtx)) {
            return;
        }
        if (svc != null && sRunning) {
            svc.mainHandler.post(svc::startFilteredScanInternal);
        } else {
            startServiceSafely(appCtx, ACTION_WATCH);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        sInstance = new WeakReference<>(this);
        refreshAdapter();
        createNotificationChannel();
        registerBtStateReceiver();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_WATCH;

        if (ACTION_STOP.equals(action) || !BleScaleBackgroundLedger.isWatchEnabled(this)) {
            explicitlyStopped = true;
            pauseBackgroundBle();
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!hasBlePermissions(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!promoteToForeground()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        explicitlyStopped = false;
        sRunning = true;

        if (ACTION_STANDBY.equals(action) || sForegroundUiActive) {
            pauseBackgroundBle();
        } else {
            startFilteredScanInternal();
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        if (BleScaleBackgroundLedger.isWatchEnabled(this) && hasBlePermissions(this)) {
            sForegroundUiActive = false;
            scheduleDirectForegroundRestart(this, 600L);
        }
    }

    @Override
    public void onDestroy() {
        pauseBackgroundBle();
        unregisterBtStateReceiver();
        mainHandler.removeCallbacksAndMessages(null);
        sInstance = new WeakReference<>(null);
        sRunning = false;
        if (!explicitlyStopped && BleScaleBackgroundLedger.isWatchEnabled(this) && hasBlePermissions(this)) {
            scheduleDirectForegroundRestart(this, 1000L);
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void pauseBackgroundBle() {
        mainHandler.removeCallbacks(resumeScanRunnable);
        mainHandler.removeCallbacks(afuCommitRunnable);
        stopScanInternal();
        clearGattQueue();
        closeActiveGatt();
        isAfuB1Active = false;
        afuLocked = false;
        isConnecting = false;
        isConnected = false;
    }

    private void refreshAdapter() {
        BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        if (bm != null) {
            bluetoothAdapter = bm.getAdapter();
            if (bluetoothAdapter != null) {
                leScanner = bluetoothAdapter.getBluetoothLeScanner();
            }
        }
    }

    private boolean matchesWatchTarget(@Nullable String address, @Nullable String name) {
        String watchId = BleScaleBackgroundLedger.getWatchDeviceId(this);
        String watchName = BleScaleBackgroundLedger.getWatchDeviceName(this);
        if (watchId != null && !watchId.isEmpty() && address != null && watchId.equalsIgnoreCase(address)) {
            return true;
        }
        return watchName != null && !watchName.isEmpty() && name != null && name.equalsIgnoreCase(watchName);
    }

    @SuppressLint("MissingPermission")
    private void startFilteredScanInternal() {
        if (sForegroundUiActive || isConnected || isConnecting) return;
        if (!BleScaleBackgroundLedger.isWatchEnabled(this) || !hasBlePermissions(this)) return;
        refreshAdapter();
        if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled() || leScanner == null) return;
        if (isScanning) return;

        String watchId = BleScaleBackgroundLedger.getWatchDeviceId(this);
        String watchName = BleScaleBackgroundLedger.getWatchDeviceName(this);
        List<ScanFilter> filters = new ArrayList<>();
        if (watchId != null && BluetoothAdapter.checkBluetoothAddress(watchId.toUpperCase(Locale.US))) {
            filters.add(new ScanFilter.Builder().setDeviceAddress(watchId.toUpperCase(Locale.US)).build());
        } else if (watchName != null && !watchName.isEmpty()) {
            filters.add(new ScanFilter.Builder().setDeviceName(watchName).build());
        } else {
            return;
        }

        try {
            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
                .build();
            leScanner.startScan(filters, settings, scanCallback);
            isScanning = true;
        } catch (Throwable ignored) {
            isScanning = false;
            scheduleScanResume(6000L);
        }
    }

    @SuppressLint("MissingPermission")
    private void stopScanInternal() {
        if (!isScanning || leScanner == null) {
            isScanning = false;
            return;
        }
        try {
            leScanner.stopScan(scanCallback);
        } catch (Throwable ignored) {
            // ignore
        }
        isScanning = false;
    }

    private void scheduleScanResume(long delayMs) {
        if (sForegroundUiActive || !BleScaleBackgroundLedger.isWatchEnabled(this)) return;
        mainHandler.removeCallbacks(resumeScanRunnable);
        mainHandler.postDelayed(resumeScanRunnable, delayMs);
    }

    @SuppressLint("MissingPermission")
    private void connectGattInternal(String deviceId, @Nullable String fallbackName) {
        refreshAdapter();
        if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) return;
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
            activeGatt =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? device.connectGatt(this, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
                    : device.connectGatt(this, false, gattCallback);
        } catch (Throwable ignored) {
            isConnecting = false;
            scheduleScanResume(4000L);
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
            } catch (Throwable ignored) {
                // ignore
            }
        }
    }

    private void sendProtocolHandshake(
        BluetoothGatt gatt,
        @Nullable String deviceName,
        List<String> serviceUuids,
        List<String> writableUuids
    ) {
        boolean hasAfuWrite = writableUuids.contains(AFU_B1_WRITE_UUID);
        boolean hasFc50 = false;
        for (String svc : serviceUuids) {
            if ("fc50".equals(uuidShort16Str(svc))) {
                hasFc50 = true;
                break;
            }
        }
        boolean isAfuName = deviceName != null && AFU_B1_NAME_PATTERN.matcher(deviceName.trim()).find();
        if (hasAfuWrite || hasFc50 || isAfuName) {
            isAfuB1Active = true;
            afuLocked = false;
            long epochSec = System.currentTimeMillis() / 1000L;
            enqueueAfuWrite(gatt, buildAfuB1TimeSync(epochSec));
            enqueueAfuWrite(gatt, buildAfuB1SyncFirst());
            enqueueAfuWrite(gatt, buildAfuB1SyncSecond());
            enqueueAfuWrite(gatt, buildAfuB1Profile(0x8e, 0xde, epochSec));
            return;
        }

        isAfuB1Active = false;
        boolean hasWelland = false;
        for (String ch : writableUuids) {
            if (ch.contains("ffb1")) {
                hasWelland = true;
                break;
            }
        }
        if (hasWelland) {
            BluetoothGattCharacteristic ch = findCharacteristic(gatt, WELLAND_WRITE_UUID);
            if (ch != null) {
                for (byte[] frame : buildWellandHandshakeFrames()) {
                    gattOpQueue.offer(new GattOp(GattOp.Kind.WRITE_CHARACTERISTIC, null, ch, frame, null));
                }
                drainGattQueue(gatt);
            }
        }

        boolean hasCurrentTime = false;
        for (String ch : writableUuids) {
            if (ch.contains("2a2b")) {
                hasCurrentTime = true;
                break;
            }
        }
        if (hasCurrentTime) {
            BluetoothGattCharacteristic ch = findCharacteristic(gatt, CURRENT_TIME_UUID);
            if (ch != null) {
                gattOpQueue.offer(
                    new GattOp(GattOp.Kind.WRITE_CHARACTERISTIC, null, ch, buildMiScaleTimeSyncFrame(), null)
                );
                drainGattQueue(gatt);
            }
        }
    }

    private void handleCharacteristicPayload(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic ch,
        byte[] raw
    ) {
        persistGattEvent(gatt, ch, raw);

        if (raw.length == 20 && (raw[0] & 0xff) == 0xaf && (raw[1] & 0xff) == 0x45) {
            isAfuB1Active = true;
            if (!isValidAfuB1Checksum(raw)) return;
            int wireType = raw[18] & 0xff;
            if (wireType == 0x51) {
                long flags = le32u(raw, 2);
                boolean locked = (flags & 0x80000000L) != 0L;
                if (locked && !afuLocked) {
                    afuLocked = true;
                    enqueueAfuWrite(gatt, buildAfuB1Ack(0x51));
                    mainHandler.removeCallbacks(afuCommitRunnable);
                    mainHandler.postDelayed(afuCommitRunnable, AFU_IDLE_COMMIT_MS);
                } else if (locked) {
                    mainHandler.removeCallbacks(afuCommitRunnable);
                    mainHandler.postDelayed(afuCommitRunnable, AFU_IDLE_COMMIT_MS);
                }
            } else if (wireType == 0x54) {
                mainHandler.removeCallbacks(afuCommitRunnable);
                afuLocked = false;
                long epochSec = System.currentTimeMillis() / 1000L;
                enqueueAfuWrite(gatt, buildAfuB1Ack(0x54));
                enqueueAfuWrite(gatt, buildAfuB1TimeSync(epochSec));
                enqueueAfuWrite(gatt, buildAfuB1SyncFirst());
                enqueueAfuWrite(gatt, buildAfuB1SyncSecond());
                enqueueAfuWrite(gatt, buildAfuB1Profile(0x8e, 0xde, epochSec));
            }
        }
    }

    private void enqueueAfuWrite(BluetoothGatt gatt, byte[] frame) {
        BluetoothGattCharacteristic ch = findCharacteristic(gatt, AFU_B1_WRITE_UUID);
        if (ch == null) return;
        gattOpQueue.offer(new GattOp(GattOp.Kind.WRITE_CHARACTERISTIC, null, ch, frame, null));
        drainGattQueue(gatt);
    }

    @Nullable
    private BluetoothGattCharacteristic findCharacteristic(BluetoothGatt gatt, String chStr) {
        UUID chUuid = UUID.fromString(chStr);
        String chShort = uuidShort16(chUuid);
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
        } catch (Throwable ignored) {
            started = false;
        }

        if (started) {
            isOpInFlight = true;
            mainHandler.removeCallbacks(gattOpTimeoutRunnable);
            mainHandler.postDelayed(gattOpTimeoutRunnable, GATT_OP_TIMEOUT_MS);
            if (op.onComplete != null) {
                // Invoke descriptor completion right after callback via current-op queue; store inline.
                pendingComplete = op.onComplete;
            }
        } else {
            if (op.onComplete != null) op.onComplete.run();
            drainGattQueue(gatt);
        }
    }

    @Nullable private Runnable pendingComplete = null;

    private void completeInFlightOp(BluetoothGatt gatt) {
        if (activeGatt != gatt) return;
        mainHandler.removeCallbacks(gattOpTimeoutRunnable);
        isOpInFlight = false;
        Runnable done = pendingComplete;
        pendingComplete = null;
        if (done != null) {
            done.run();
        }
        drainGattQueue(gatt);
    }

    private void clearGattQueue() {
        mainHandler.removeCallbacks(gattOpTimeoutRunnable);
        isOpInFlight = false;
        pendingComplete = null;
        gattOpQueue.clear();
    }

    private void persistAdvertisementEvent(
        String deviceId,
        @Nullable String deviceName,
        int rssi,
        ScanRecord record
    ) {
        try {
            JSONObject sDataJson = new JSONObject();
            Map<ParcelUuid, byte[]> sData = record.getServiceData();
            if (sData != null) {
                for (Map.Entry<ParcelUuid, byte[]> entry : sData.entrySet()) {
                    if (entry.getKey() == null || entry.getKey().getUuid() == null || entry.getValue() == null) {
                        continue;
                    }
                    sDataJson.put(entry.getKey().getUuid().toString().toLowerCase(Locale.US), toByteJsonArray(entry.getValue()));
                }
            }
            JSONObject mDataJson = new JSONObject();
            SparseArray<byte[]> mData = record.getManufacturerSpecificData();
            if (mData != null) {
                for (int i = 0; i < mData.size(); i++) {
                    byte[] val = mData.valueAt(i);
                    if (val != null) {
                        mDataJson.put(String.format(Locale.US, "%04x", mData.keyAt(i) & 0xffff), toByteJsonArray(val));
                    }
                }
            }
            if (sDataJson.length() == 0 && mDataJson.length() == 0) return;

            JSONArray uuidArr = new JSONArray();
            if (record.getServiceUuids() != null) {
                for (ParcelUuid pu : record.getServiceUuids()) {
                    if (pu != null && pu.getUuid() != null) {
                        uuidArr.put(pu.getUuid().toString().toLowerCase(Locale.US));
                    }
                }
            }

            JSONObject ev = new JSONObject();
            ev.put("kind", "adv");
            ev.put("timestampMs", System.currentTimeMillis());
            ev.put("deviceId", deviceId);
            if (deviceName != null && !deviceName.isEmpty()) ev.put("deviceName", deviceName);
            ev.put("rssi", rssi);
            if (uuidArr.length() > 0) ev.put("serviceUuids", uuidArr);
            if (sDataJson.length() > 0) ev.put("serviceData", sDataJson);
            if (mDataJson.length() > 0) ev.put("manufacturerData", mDataJson);
            BleScaleBackgroundLedger.appendEvent(this, ev);
        } catch (Throwable ignored) {
            // ignore
        }
    }

    private void persistGattEvent(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic ch,
        byte[] raw
    ) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("kind", "gatt");
            ev.put("timestampMs", System.currentTimeMillis());
            ev.put("deviceId", gatt.getDevice() != null ? gatt.getDevice().getAddress() : "");
            if (activeDeviceName != null && !activeDeviceName.isEmpty()) {
                ev.put("deviceName", activeDeviceName);
            }
            ev.put(
                "serviceUuid",
                ch.getService() != null ? ch.getService().getUuid().toString().toLowerCase(Locale.US) : ""
            );
            ev.put("characteristicUuid", ch.getUuid().toString().toLowerCase(Locale.US));
            ev.put("bytes", toByteJsonArray(raw));
            ev.put("rawHex", toHex(raw));
            BleScaleBackgroundLedger.appendEvent(this, ev);
        } catch (Throwable ignored) {
            // ignore
        }
    }

    private void persistDisconnectEvent(@Nullable String deviceId, @Nullable String deviceName) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("kind", "disconnect");
            ev.put("timestampMs", System.currentTimeMillis());
            if (deviceId != null) ev.put("deviceId", deviceId);
            if (deviceName != null && !deviceName.isEmpty()) ev.put("deviceName", deviceName);
            BleScaleBackgroundLedger.appendEvent(this, ev);
        } catch (Throwable ignored) {
            // ignore
        }
    }

    private boolean promoteToForeground() {
        Notification notification = buildNotification();
        try {
            int fgType =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                    ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
                    : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
            return true;
        } catch (Throwable ignored) {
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
        } catch (Throwable ignored) {
            // ignore
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 1, openIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_steps)
            .setContentTitle("轻衡健康 · 体脂秤自动记录")
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentIntent)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            CHANNEL_ID,
            "体脂秤自动记录服务",
            NotificationManager.IMPORTANCE_LOW
        );
        ch.setDescription("保持后台低功耗监听已绑定体脂秤");
        ch.setShowBadge(false);
        ch.setSound(null, null);
        ch.enableVibration(false);
        nm.createNotificationChannel(ch);
    }

    private void registerBtStateReceiver() {
        if (btReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(btStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(btStateReceiver, filter);
            }
            btReceiverRegistered = true;
        } catch (Throwable ignored) {
            btReceiverRegistered = false;
        }
    }

    private void unregisterBtStateReceiver() {
        if (!btReceiverRegistered) return;
        try {
            unregisterReceiver(btStateReceiver);
        } catch (Throwable ignored) {
            // ignore
        }
        btReceiverRegistered = false;
    }

    private static void scheduleDirectForegroundRestart(Context context, long delayMs) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent svcIntent = new Intent(context.getApplicationContext(), BleScaleBackgroundService.class);
        svcIntent.setAction(ACTION_WATCH);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? PendingIntent.getForegroundService(
                    context.getApplicationContext(),
                    DIRECT_FGS_RESTART_REQ_CODE,
                    svcIntent,
                    flags
                )
                : PendingIntent.getService(
                    context.getApplicationContext(),
                    DIRECT_FGS_RESTART_REQ_CODE,
                    svcIntent,
                    flags
                );
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(
                        AlarmManager.ELAPSED_REALTIME_WAKEUP,
                        SystemClock.elapsedRealtime() + delayMs,
                        pi
                    );
                } else {
                    am.setAndAllowWhileIdle(
                        AlarmManager.ELAPSED_REALTIME_WAKEUP,
                        SystemClock.elapsedRealtime() + delayMs,
                        pi
                    );
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + delayMs,
                    pi
                );
            } else {
                am.set(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + delayMs,
                    pi
                );
            }
        } catch (Throwable ignored) {
            // ignore
        }
    }

    /* ==================== Protocol Helpers (matching bleScaleProtocol.ts) ==================== */

    private byte[] withAfuB1Checksum(byte[] frame) {
        int sum = 0;
        for (int i = 2; i <= 18; i++) sum += frame[i] & 0xff;
        frame[19] = (byte) (sum & 0x1f);
        return frame;
    }

    private boolean isValidAfuB1Checksum(byte[] frame) {
        if (frame.length != 20) return false;
        int sum = 0;
        for (int i = 2; i <= 18; i++) sum += frame[i] & 0xff;
        return (sum & 0x1f) == (frame[19] & 0x1f);
    }

    private byte[] buildAfuB1TimeSync(long epochSec) {
        byte[] f = new byte[20];
        f[0] = (byte) 0xaf;
        f[1] = 0x45;
        f[2] = 0x16;
        putLe32(f, 3, epochSec);
        f[7] = 0x20;
        f[18] = 0x5f;
        return withAfuB1Checksum(f);
    }

    private byte[] buildAfuB1SyncFirst() {
        return withAfuB1Checksum(new byte[] {
            (byte) 0xaf, 0x45, 0x04, 0x00, 0x01, (byte) 0xaf, (byte) 0xb6, 0x17, 0x1d, 0x01,
            0x00, 0x02, (byte) 0xb4, (byte) 0xc6, 0x1b, 0x56, 0x01, 0x00, 0x62, 0x00
        });
    }

    private byte[] buildAfuB1SyncSecond() {
        return withAfuB1Checksum(new byte[] {
            (byte) 0xaf, 0x45, 0x04, 0x01, 0x03, (byte) 0xa5, (byte) 0xf8, 0x11, 0x1d, 0x02,
            0x00, 0x04, (byte) 0xb4, (byte) 0xc6, 0x1b, 0x1d, 0x01, 0x00, 0x62, 0x00
        });
    }

    private byte[] buildAfuB1Profile(int code, int openByte, long epochSec) {
        int age = BleScaleBackgroundLedger.getProfileAge(this);
        boolean isMale = BleScaleBackgroundLedger.isProfileMale(this);
        int targetX100 = Math.max(0, Math.min(0xffff, Math.round(BleScaleBackgroundLedger.getProfileTargetKg(this) * 100f)));

        byte[] f = new byte[20];
        f[0] = (byte) 0xaf;
        f[1] = 0x45;
        f[2] = (byte) code;
        putLe32(f, 3, epochSec);
        f[7] = 0;
        f[8] = 1;
        f[9] = (byte) 0xaf;
        f[10] = (byte) openByte;
        f[11] = 0x17;
        f[12] = (byte) Math.max(0, Math.min(255, age));
        f[13] = (byte) (isMale ? 1 : 0);
        f[14] = (byte) (targetX100 & 0xff);
        f[15] = (byte) ((targetX100 >>> 8) & 0xff);
        f[16] = 0x03;
        f[17] = 0;
        f[18] = 0x61;
        return withAfuB1Checksum(f);
    }

    private byte[] buildAfuB1Ack(int replyType) {
        byte[] f = new byte[20];
        f[0] = (byte) 0xaf;
        f[1] = 0x45;
        f[2] = 0x12;
        f[3] = (byte) (replyType & 0xff);
        f[18] = 0x5f;
        return withAfuB1Checksum(f);
    }

    private byte[] buildAfuB1ChunkRequest() {
        byte[] f = new byte[20];
        f[0] = (byte) 0xaf;
        f[1] = 0x45;
        f[2] = 0x14;
        f[18] = 0x5f;
        return withAfuB1Checksum(f);
    }

    private List<byte[]> buildWellandHandshakeFrames() {
        Calendar now = Calendar.getInstance();
        byte[] unitKg = new byte[20];
        unitKg[0] = (byte) 0xac;
        unitKg[1] = 0x02;
        unitKg[2] = 0x00;
        unitKg[18] = (byte) 0xfe;
        int uSum = 0;
        for (int i = 0; i < 19; i++) uSum = (uSum + (unitKg[i] & 0xff)) & 0xff;
        unitKg[19] = (byte) uSum;

        byte[] timeFrame = new byte[20];
        timeFrame[0] = (byte) 0xac;
        timeFrame[1] = 0x02;
        timeFrame[2] = (byte) (now.get(Calendar.YEAR) - 2000);
        timeFrame[3] = (byte) (now.get(Calendar.MONTH) + 1);
        timeFrame[4] = (byte) now.get(Calendar.DAY_OF_MONTH);
        timeFrame[5] = (byte) now.get(Calendar.HOUR_OF_DAY);
        timeFrame[6] = (byte) now.get(Calendar.MINUTE);
        timeFrame[7] = (byte) now.get(Calendar.SECOND);
        timeFrame[18] = (byte) 0xfd;
        int tSum = 0;
        for (int i = 0; i < 19; i++) tSum = (tSum + (timeFrame[i] & 0xff)) & 0xff;
        timeFrame[19] = (byte) tSum;
        return Arrays.asList(unitKg, timeFrame);
    }

    private byte[] buildMiScaleTimeSyncFrame() {
        Calendar now = Calendar.getInstance();
        int year = now.get(Calendar.YEAR);
        return new byte[] {
            (byte) (year & 0xff),
            (byte) ((year >>> 8) & 0xff),
            (byte) (now.get(Calendar.MONTH) + 1),
            (byte) now.get(Calendar.DAY_OF_MONTH),
            (byte) now.get(Calendar.HOUR_OF_DAY),
            (byte) now.get(Calendar.MINUTE),
            (byte) now.get(Calendar.SECOND),
            0, 0, 1
        };
    }

    private static void putLe32(byte[] buf, int offset, long val) {
        buf[offset] = (byte) (val & 0xff);
        buf[offset + 1] = (byte) ((val >>> 8) & 0xff);
        buf[offset + 2] = (byte) ((val >>> 16) & 0xff);
        buf[offset + 3] = (byte) ((val >>> 24) & 0xff);
    }

    private static long le32u(byte[] b, int offset) {
        return (
            ((b[offset] & 0xffL)) |
            ((b[offset + 1] & 0xffL) << 8) |
            ((b[offset + 2] & 0xffL) << 16) |
            ((b[offset + 3] & 0xffL) << 24)
        );
    }

    private static JSONArray toByteJsonArray(byte[] bytes) {
        JSONArray arr = new JSONArray();
        for (byte b : bytes) {
            arr.put(b & 0xff);
        }
        return arr;
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < bytes.length; i++) {
            if (i > 0) sb.append(' ');
            sb.append(String.format(Locale.US, "%02x", bytes[i] & 0xff));
        }
        return sb.toString();
    }

    private static String uuidShort16(UUID uuid) {
        return uuidShort16Str(uuid.toString());
    }

    private static String uuidShort16Str(String raw) {
        String full = raw.toLowerCase(Locale.US);
        if (full.length() == 36 && full.startsWith("0000") && full.endsWith("-0000-1000-8000-00805f9b34fb")) {
            return full.substring(4, 8);
        }
        return full;
    }
}
