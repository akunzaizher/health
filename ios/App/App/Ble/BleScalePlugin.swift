import Foundation
import CoreBluetooth
import Capacitor

/**
 * Capacitor 原生蓝牙体脂秤插件（iOS CoreBluetooth）：
 * - 仅上报疑似体脂秤或已绑定目标设备，并透传 serviceData / manufacturerData；
 * - 订阅除系统通用服务（1800/1801/180a/180f）外的全部 notify/indicate 特征并触发 servicesReady；
 * - 支持跨服务按 characteristicUuid 查找写入，兼容 AFU-BH-TZ-B1 等私有服务架构。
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

    private let ignoredGenericServices: Set<String> = ["1800", "1801", "180a", "180f"]
    private let strictScaleServices: Set<String> = ["fc50", "ffb0", "181d", "181b"]
    private let scaleNameRegex = try? NSRegularExpression(
        pattern: "(^afu[-_\\s]?|afu-bh-tz|afu-wl-tz|蚂蚁阿福|阿福体脂秤|boohee|薄荷|mi[\\s_-]?scale|mibfs|mibcs|xmtzc|xiaomi.*scale|小米体脂秤|小米体重秤|huawei.*scale|ch18|ah100|hem-b19|华为体脂秤|honor.*scale|lnd-b19|荣耀体脂秤|yunmai|云麦|welland|icomon|fitdays|沃莱|qn-scale|yolanda|轻牛|云康宝|picooc|有品|keep.*scale|keep.*s[123]|keep体脂秤|lifesense|transtek|乐心|senssun|if_b[27]|香山|omron|hbf-|hn-290|欧姆龙|renpho|es-26|es-cs20|es-br|chipsea|okok|cs-?scale|bf-?\\d{3}|芯海|体脂秤|体重秤|smart[\\s_-]?scale|body[\\s_-]?fat|weight[\\s_-]?scale|electronic[\\s_-]?scale|bluetooth[\\s_-]?scale|health[\\s_-]?scale)",
        options: [.caseInsensitive]
    )

    private var centralManager: CBCentralManager?
    private var discoveredPeripherals: [String: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var activeDeviceId: String?
    private var activeDeviceName: String?

    private var isScanning = false
    private var isManualScan = false
    private var isConnected = false
    private var isConnecting = false
    private var autoWatchEnabled = false
    private var watchDeviceId: String?
    private var watchDeviceName: String?
    private var scanTimer: Timer?
    private var watchRetryWork: DispatchWorkItem?
    private var pendingConnectCall: CAPPluginCall?

    private var pendingServiceDiscoverCount = 0
    private var discoveredServiceUuids: [String] = []
    private var discoveredCharUuids: [String] = []
    private var discoveredWritableUuids: [String] = []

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

    private func isLikelyScaleAdvertisement(name: String?, serviceUuids: [CBUUID], serviceDataKeys: [CBUUID]) -> Bool {
        if let trimmed = name?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty,
           let regex = scaleNameRegex {
            let range = NSRange(location: 0, length: trimmed.utf16.count)
            if regex.firstMatch(in: trimmed, options: [], range: range) != nil {
                return true
            }
        }
        for u in serviceUuids {
            if strictScaleServices.contains(shortUuid(u)) { return true }
        }
        for k in serviceDataKeys {
            if strictScaleServices.contains(shortUuid(k)) { return true }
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

    private func emitServicesReady() {
        var data: [String: Any] = [
            "serviceUuids": discoveredServiceUuids,
            "characteristicUuids": discoveredCharUuids,
            "writableCharacteristicUuids": discoveredWritableUuids
        ]
        if let id = activeDeviceId { data["deviceId"] = id }
        if let name = activeDeviceName { data["deviceName"] = name }
        notifyListeners("servicesReady", data: data)
    }

    private func stopScanInternal() {
        scanTimer?.invalidate()
        scanTimer = nil
        isManualScan = false
        if isScanning {
            centralManager?.stopScan()
            isScanning = false
        }
    }

    private func startAutoWatchScanIfReady() {
        guard autoWatchEnabled, !isConnected, !isConnecting, !isManualScan else { return }
        let cm = ensureCentral()
        guard cm.state == .poweredOn else { return }
        stopScanInternal()
        cm.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        isScanning = true
        isManualScan = false
        emitConnectionState(id: watchDeviceId, name: watchDeviceName, state: "watching")
    }

    private func scheduleAutoWatchRetry(delaySeconds: TimeInterval = 4.0) {
        watchRetryWork?.cancel()
        guard autoWatchEnabled else { return }
        let work = DispatchWorkItem { [weak self] in
            self?.startAutoWatchScanIfReady()
        }
        watchRetryWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delaySeconds, execute: work)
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

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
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
        isManualScan = true
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "scanning")

        scanTimer = Timer.scheduledTimer(withTimeInterval: Double(timeoutMs) / 1000.0, repeats: false) { [weak self] _ in
            guard let self = self else { return }
            self.stopScanInternal()
            if self.autoWatchEnabled && !self.isConnected && !self.isConnecting {
                self.startAutoWatchScanIfReady()
            }
        }
        call.resolve(["started": true])
    }

    @objc public func stopScan(_ call: CAPPluginCall) {
        let wasManual = isManualScan
        stopScanInternal()
        if wasManual && autoWatchEnabled && !isConnected && !isConnecting {
            startAutoWatchScanIfReady()
        }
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
        watchRetryWork?.cancel()
        if let p = activePeripheral {
            centralManager?.cancelPeripheralConnection(p)
        }
        activePeripheral = nil
        isConnected = false
        isConnecting = false
        emitConnectionState(id: activeDeviceId, name: activeDeviceName, state: "disconnected")
        if autoWatchEnabled {
            scheduleAutoWatchRetry(delaySeconds: 8.0)
        }
        call.resolve(["disconnected": true])
    }

    @objc public func writeCharacteristic(_ call: CAPPluginCall) {
        guard let peripheral = activePeripheral, isConnected,
              let chStr = call.getString("characteristicUuid"), !chStr.isEmpty,
              let byteList = call.getArray("bytes", Int.self) else {
            call.resolve(["ok": false])
            return
        }
        let chTarget = CBUUID(string: chStr)
        let chShort = shortUuid(chTarget)
        var targetChar: CBCharacteristic?

        if let svcStr = call.getString("serviceUuid"), !svcStr.isEmpty {
            let svcTarget = CBUUID(string: svcStr)
            if let service = peripheral.services?.first(where: { $0.uuid == svcTarget || shortUuid($0.uuid) == shortUuid(svcTarget) }) {
                targetChar = service.characteristics?.first(where: { $0.uuid == chTarget || shortUuid($0.uuid) == chShort })
            }
        }
        if targetChar == nil {
            for svc in peripheral.services ?? [] {
                if let found = svc.characteristics?.first(where: { $0.uuid == chTarget || shortUuid($0.uuid) == chShort }) {
                    targetChar = found
                    break
                }
            }
        }
        guard let characteristic = targetChar else {
            call.resolve(["ok": false])
            return
        }
        let data = Data(byteList.map { UInt8(truncatingIfNeeded: $0) })
        let writeType: CBCharacteristicWriteType = characteristic.properties.contains(.write)
            ? .withResponse
            : .withoutResponse
        peripheral.writeValue(data, for: characteristic, type: writeType)
        call.resolve(["ok": true])
    }

    @objc public func startAutoWatch(_ call: CAPPluginCall) {
        watchDeviceId = call.getString("deviceId")
        watchDeviceName = call.getString("name")
        autoWatchEnabled = true
        let cm = ensureCentral()
        if cm.state == .poweredOn && !isConnected && !isConnecting && !isManualScan {
            startAutoWatchScanIfReady()
            call.resolve(["watching": true])
        } else {
            call.resolve(["watching": cm.state == .poweredOn])
        }
    }

    @objc public func stopAutoWatch(_ call: CAPPluginCall) {
        autoWatchEnabled = false
        watchRetryWork?.cancel()
        if !isManualScan {
            stopScanInternal()
        }
        call.resolve(["watching": false])
    }

    // MARK: - CBCentralManagerDelegate

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn && autoWatchEnabled && !isConnected && !isConnecting && !isManualScan {
            startAutoWatchScanIfReady()
        } else if central.state == .poweredOff {
            isScanning = false
            isManualScan = false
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
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name
        let rawServiceUuids = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
        let rawServiceData = (advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data]) ?? [:]
        let isWatchTarget = matchesWatchTarget(id: id, name: name)
        let isScale = isLikelyScaleAdvertisement(name: name, serviceUuids: rawServiceUuids, serviceDataKeys: Array(rawServiceData.keys))

        guard isWatchTarget || isScale else { return }

        discoveredPeripherals[id] = peripheral
        let serviceUuids = rawServiceUuids.map { fullUuid($0) }

        var serviceDataMap: [String: [Int]] = [:]
        for (k, v) in rawServiceData {
            serviceDataMap[fullUuid(k)] = [UInt8](v).map { Int($0) }
        }

        var data: [String: Any] = [
            "deviceId": id,
            "rssi": RSSI.intValue,
            "serviceUuids": serviceUuids
        ]
        if let n = name, !n.isEmpty {
            data["name"] = n
        }
        if !serviceDataMap.isEmpty {
            data["serviceData"] = serviceDataMap
        }
        if let mfg = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data, mfg.count >= 2 {
            let bytes = [UInt8](mfg)
            let companyId = (Int(bytes[1]) << 8) | Int(bytes[0])
            let key = String(format: "%04x", companyId)
            data["manufacturerData"] = [key: bytes.dropFirst(2).map { Int($0) }]
        }
        notifyListeners("deviceDiscovered", data: data)

        if autoWatchEnabled && !isConnected && !isConnecting && !isManualScan && isWatchTarget {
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
        discoveredServiceUuids = []
        discoveredCharUuids = []
        discoveredWritableUuids = []
        pendingServiceDiscoverCount = 0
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
        discoveredServiceUuids = services.map { fullUuid($0.uuid) }
        discoveredCharUuids = []
        discoveredWritableUuids = []
        pendingServiceDiscoverCount = services.count
        if services.isEmpty {
            emitServicesReady()
            return
        }
        for svc in services {
            peripheral.discoverCharacteristics(nil, for: svc)
        }
    }

    public func peripheral(
        _ peripheral: CBPeripheral,
        didDiscoverCharacteristicsFor service: CBService,
        error: Error?
    ) {
        defer {
            pendingServiceDiscoverCount = max(0, pendingServiceDiscoverCount - 1)
            if pendingServiceDiscoverCount == 0 {
                emitServicesReady()
            }
        }
        guard error == nil, let chars = service.characteristics else { return }
        let skipGeneric = ignoredGenericServices.contains(shortUuid(service.uuid))
        for ch in chars {
            let full = fullUuid(ch.uuid)
            discoveredCharUuids.append(full)
            let canWrite = ch.properties.contains(.write) || ch.properties.contains(.writeWithoutResponse)
            if canWrite && !skipGeneric {
                discoveredWritableUuids.append(full)
            }
            if skipGeneric { continue }
            let canNotify = ch.properties.contains(.notify) || ch.properties.contains(.indicate)
            if canNotify {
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
