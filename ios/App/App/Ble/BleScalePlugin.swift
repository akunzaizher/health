import Foundation
import CoreBluetooth
import Capacitor

/**
 * Capacitor 原生蓝牙体脂秤插件（iOS CoreBluetooth）：
 * - 优先支持蚂蚁阿福沃莱款 AFU-WL-TZ-A1（0xFFB0 / 0xFFB1 / 0xFFB2）、Chipsea（0xFFF0）及标准体脂秤（0x181D / 0x181B）；
 * - 方法签名与事件格式与 Android BleScalePlugin 完全一致；
 * - 支持低功耗 autoWatch 自动守候上秤广播并连接读数。
 */
@objc(BleScalePlugin)
public class BleScalePlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralDelegate {
    public let identifier = "BleScalePlugin"
    public let jsName = "BleScale"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeCharacteristic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startAutoWatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopAutoWatch", returnType: CAPPluginReturnPromise)
    ]

    private let targetServiceShorts: Set<String> = ["ffb0", "fff0", "181d", "181b"]
    private let targetNotifyShorts: Set<String> = ["ffb2", "fff1", "fff4", "2a9d", "2a9c"]

    private var centralManager: CBCentralManager?
    private var discoveredPeripherals: [String: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var activeDeviceId: String?
    private var activeDeviceName: String?

    private var isScanning = false
    private var isConnected = false
    private var isConnecting = false
    private var autoWatchEnabled = false
    private var watchDeviceId: String?
    private var watchDeviceName: String?
    private var scanTimer: Timer?
    private var watchRetryWork: DispatchWorkItem?
    private var pendingConnectCall: CAPPluginCall?

    private func ensureCentral() -> CBCentralManager {
        if let cm = centralManager {
            return cm
        }
        let cm = CBCentralManager(delegate: self, queue: .main)
        centralManager = cm
        return cm
    }

    private func permissionString() -> String {
        if #available(iOS 13.1, *) {
            switch CBCentralManager.authorization {
            case .allowedAlways:
                return "granted"
            case .denied, .restricted:
                return "denied"
            case .notDetermined:
                return "prompt"
            @unknown default:
                return "prompt"
            }
        }
        return "granted"
    }

    private func shortUuid(_ uuid: CBUUID) -> String {
        let low = uuid.uuidString.lowercased()
        if low.count == 36 && low.hasPrefix("0000") && low.hasSuffix("-0000-1000-8000-00805f9b34fb") {
            let start = low.index(low.startIndex, offsetBy: 4)
            let end = low.index(start, offsetBy: 4)
            return String(low[start..<end])
        }
        return low
    }

    private func fullUuid(_ uuid: CBUUID) -> String {
        let low = uuid.uuidString.lowercased()
        if low.count == 4 {
            return "0000\(low)-0000-1000-8000-00805f9b34fb"
        }
        return low
    }

    private func matchesWatchTarget(id: String, name: String?) -> Bool {
        if let wid = watchDeviceId, !wid.isEmpty, wid.caseInsensitiveCompare(id) == .orderedSame {
            return true
        }
        if let wname = watchDeviceName, !wname.isEmpty,
           let n = name, n.caseInsensitiveCompare(wname) == .orderedSame {
            return true
        }
        return false
    }

    private func emitConnectionState(id: String?, name: String?, state: String) {
        var data: [String: Any] = ["state": state]
        if let id = id { data["deviceId"] = id }
        if let name = name { data["deviceName"] = name }
        notifyListeners("connectionState", data: data)
    }

    private func emitError(_ message: String) {
        notifyListeners("bleError", data: ["message": message])
    }

    private func stopScanInternal() {
        scanTimer?.invalidate()
        scanTimer = nil
        if isScanning {
            centralManager?.stopScan()
            isScanning = false
        }
    }

    private func startAutoWatchScanIfReady() {
        guard autoWatchEnabled, !isConnected, !isConnecting else { return }
        let cm = ensureCentral()
        guard cm.state == .poweredOn else { return }
        stopScanInternal()
        cm.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        isScanning = true
        emitConnectionState(id: watchDeviceId, name: watchDeviceName, state: "watching")
    }

    private func scheduleAutoWatchRetry() {
        watchRetryWork?.cancel()
        guard autoWatchEnabled else { return }
        let work = DispatchWorkItem { [weak self] in
            self?.startAutoWatchScanIfReady()
        }
        watchRetryWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 4.0, execute: work)
    }

    @objc public func checkAvailability(_ call: CAPPluginCall) {
        let cm = ensureCentral()
        let enabled = cm.state == .poweredOn
        let perm = permissionString()
        var res: [String: Any] = [
            "supported": cm.state != .unsupported,
            "bluetoothEnabled": enabled,
            "permissionState": perm
        ]
        if cm.state == .unsupported {
            res["errorMessage"] = "当前设备不支持低功耗蓝牙"
        } else if cm.state == .poweredOff {
            res["errorMessage"] = "请先开启手机蓝牙"
        }
        call.resolve(res)
    }

    @objc public func requestPermissions(_ call: CAPPluginCall) {
        _ = ensureCentral()
        call.resolve(["permissionState": permissionString()])
    }

    @objc public func startScan(_ call: CAPPluginCall) {
        let cm = ensureCentral()
        guard cm.state == .poweredOn else {
            call.reject("请先开启手机蓝牙")
            return
        }
        let timeoutMs = max(3000, min(30000, call.getInt("timeoutMs") ?? 12000))
        stopScanInternal()
        cm.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        isScanning = true
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "scanning")

        scanTimer = Timer.scheduledTimer(withTimeInterval: Double(timeoutMs) / 1000.0, repeats: false) { [weak self] _ in
            self?.stopScanInternal()
        }
        call.resolve(["started": true])
    }

    @objc public func stopScan(_ call: CAPPluginCall) {
        stopScanInternal()
        call.resolve(["stopped": true])
    }

    @objc public func connect(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), !deviceId.isEmpty else {
            call.reject("缺少设备地址")
            return
        }
        let cm = ensureCentral()
        guard cm.state == .poweredOn else {
            call.reject("请先开启手机蓝牙")
            return
        }
        stopScanInternal()

        var peripheral = discoveredPeripherals[deviceId]
        if peripheral == nil, let uuid = UUID(uuidString: deviceId) {
            let retrieved = cm.retrievePeripherals(withIdentifiers: [uuid])
            peripheral = retrieved.first
        }
        guard let target = peripheral else {
            call.reject("未找到对应体脂秤，请先扫描")
            return
        }

        if let current = activePeripheral, current.identifier != target.identifier {
            cm.cancelPeripheralConnection(current)
        }
        pendingConnectCall = call
        activePeripheral = target
        activeDeviceId = target.identifier.uuidString
        activeDeviceName = target.name
        target.delegate = self
        isConnecting = true
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "connecting")
        cm.connect(target, options: nil)
    }

    @objc public func disconnect(_ call: CAPPluginCall) {
        autoWatchEnabled = false
        watchRetryWork?.cancel()
        if let p = activePeripheral {
            centralManager?.cancelPeripheralConnection(p)
        }
        activePeripheral = nil
        isConnected = false
        isConnecting = false
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "disconnected")
        call.resolve(["disconnected": true])
    }

    @objc public func writeCharacteristic(_ call: CAPPluginCall) {
        guard let peripheral = activePeripheral, isConnected,
              let svcStr = call.getString("serviceUuid"),
              let chStr = call.getString("characteristicUuid"),
              let byteList = call.getArray("bytes", Int.self) else {
            call.resolve(["ok": false])
            return
        }
        let svcTarget = CBUUID(string: svcStr)
        let chTarget = CBUUID(string: chStr)
        guard let service = peripheral.services?.first(where: { $0.uuid == svcTarget || shortUuid($0.uuid) == shortUuid(svcTarget) }),
              let characteristic = service.characteristics?.first(where: { $0.uuid == chTarget || shortUuid($0.uuid) == shortUuid(chTarget) }) else {
            call.resolve(["ok": false])
            return
        }
        let data = Data(byteList.map { UInt8(truncatingIfNeeded: $0) })
        let writeType: CBCharacteristicWriteType = characteristic.properties.contains(.writeWithoutResponse)
            ? .withoutResponse
            : .withResponse
        peripheral.writeValue(data, for: characteristic, type: writeType)
        call.resolve(["ok": true])
    }

    @objc public func startAutoWatch(_ call: CAPPluginCall) {
        watchDeviceId = call.getString("deviceId")
        watchDeviceName = call.getString("name")
        autoWatchEnabled = true
        let cm = ensureCentral()
        if cm.state == .poweredOn && !isConnected && !isConnecting {
            startAutoWatchScanIfReady()
            call.resolve(["watching": true])
        } else {
            call.resolve(["watching": cm.state == .poweredOn])
        }
    }

    @objc public func stopAutoWatch(_ call: CAPPluginCall) {
        autoWatchEnabled = false
        watchRetryWork?.cancel()
        stopScanInternal()
        call.resolve(["watching": false])
    }

    // MARK: - CBCentralManagerDelegate

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn && autoWatchEnabled && !isConnected && !isConnecting {
            startAutoWatchScanIfReady()
        } else if central.state == .poweredOff {
            isScanning = false
            isConnected = false
            isConnecting = false
            emitError("请先开启手机蓝牙")
        }
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let id = peripheral.identifier.uuidString
        discoveredPeripherals[id] = peripheral
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name
        let serviceUuids = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID])?.map { fullUuid($0) } ?? []

        var data: [String: Any] = [
            "deviceId": id,
            "rssi": RSSI.intValue,
            "serviceUuids": serviceUuids
        ]
        if let n = name, !n.isEmpty {
            data["name"] = n
        }
        notifyListeners("deviceDiscovered", data: data)

        if autoWatchEnabled && !isConnected && !isConnecting && matchesWatchTarget(id: id, name: name) {
            stopScanInternal()
            activePeripheral = peripheral
            activeDeviceId = id
            activeDeviceName = name
            peripheral.delegate = self
            isConnecting = true
            emitConnectionState(id: id, name: name, state: "connecting")
            central.connect(peripheral, options: nil)
        }
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        isConnecting = false
        isConnected = true
        activePeripheral = peripheral
        activeDeviceId = peripheral.identifier.uuidString
        activeDeviceName = peripheral.name
        peripheral.delegate = self
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "connected")
        peripheral.discoverServices(nil)

        if let call = pendingConnectCall {
            pendingConnectCall = nil
            var res: [String: Any] = ["connected": true]
            if let n = activeDeviceName { res["name"] = n }
            call.resolve(res)
        }
    }

    public func centralManager(
        _ central: CBCentralManager,
        didFailToConnect peripheral: CBPeripheral,
        error: Error?
    ) {
        isConnecting = false
        isConnected = false
        if let call = pendingConnectCall {
            pendingConnectCall = nil
            call.reject("连接体脂秤失败")
        }
        emitConnectionState(id: peripheral.identifier.uuidString, name: peripheral.name, state: "disconnected")
        scheduleAutoWatchRetry()
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDisconnectPeripheral peripheral: CBPeripheral,
        error: Error?
    ) {
        isConnecting = false
        isConnected = false
        activePeripheral = nil
        emitConnectionState(id: peripheral.identifier.uuidString, name: peripheral.name, state: "disconnected")
        scheduleAutoWatchRetry()
    }

    // MARK: - CBPeripheralDelegate

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard error == nil, let services = peripheral.services else { return }
        for svc in services {
            peripheral.discoverCharacteristics(nil, for: svc)
        }
    }

    public func peripheral(
        _ peripheral: CBPeripheral,
        didDiscoverCharacteristicsFor service: CBService,
        error: Error?
    ) {
        guard error == nil, let chars = service.characteristics else { return }
        let isTargetService = targetServiceShorts.contains(shortUuid(service.uuid))
        for ch in chars {
            let canNotify = ch.properties.contains(.notify) || ch.properties.contains(.indicate)
            guard canNotify else { continue }
            if isTargetService || targetNotifyShorts.contains(shortUuid(ch.uuid)) {
                peripheral.setNotifyValue(true, for: ch)
            }
        }
    }

    public func peripheral(
        _ peripheral: CBPeripheral,
        didUpdateValueFor characteristic: CBCharacteristic,
        error: Error?
    ) {
        guard error == nil, let data = characteristic.value, !data.isEmpty else { return }
        let bytes = [UInt8](data).map { Int($0) }
        let hex = data.map { String(format: "%02x", $0) }.joined(separator: " ")
        let svcUuid = characteristic.service.map { fullUuid($0.uuid) } ?? ""
        notifyListeners("characteristicValue", data: [
            "deviceId": peripheral.identifier.uuidString,
            "serviceUuid": svcUuid,
            "characteristicUuid": fullUuid(characteristic.uuid),
            "bytes": bytes,
            "rawHex": hex
        ])
    }
}
