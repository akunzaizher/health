import Foundation
import CoreLocation
import CoreMotion
import Capacitor

/**
 * Capacitor 原生精准定位插件（iOS CoreLocation + CMMotionActivityManager）：
 * - 零 HealthKit 付费 Entitlement 依赖，100% 兼容 AltStore / SideStore / TrollStore 自签安装；
 * - 精准校验 iOS 14+ accuracyAuthorization（.fullAccuracy -> "precise"）；
 * - 结合 GPS 速度与运动活动识别（automotive / cycling）联动 BackgroundPedometerPlugin 屏蔽乘车误计。
 */
@objc(PreciseLocationPlugin)
public class PreciseLocationPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "PreciseLocationPlugin"
    public let jsName = "PreciseLocation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPrecisePermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startTracking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopTracking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise)
    ]

    private let locationManager = CLLocationManager()
    private let motionActivityManager = CMMotionActivityManager()
    private var pendingPermCall: CAPPluginCall?
    private var isTracking = false
    private var vehicleSuppressed = false
    private var highSpeedSinceMs: Double = 0
    private var lowSpeedSinceMs: Double = 0
    private var lastHighSpeedMs: Double = 0
    private var motionVehicleActive = false

    override public func load() {
        super.load()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
        locationManager.activityType = .fitness
        locationManager.distanceFilter = 5.0
    }

    deinit {
        stopTrackingInternal()
    }

    private func permissionStateString() -> String {
        let status: CLAuthorizationStatus
        if #available(iOS 14.0, *) {
            status = locationManager.authorizationStatus
        } else {
            status = CLLocationManager.authorizationStatus()
        }
        switch status {
        case .authorizedWhenInUse, .authorizedAlways:
            return "granted"
        case .denied, .restricted:
            return "denied"
        case .notDetermined:
            return "prompt"
        @unknown default:
            return "prompt"
        }
    }

    private func accuracyLevelString() -> String {
        let perm = permissionStateString()
        guard perm == "granted" else { return "unknown" }
        if #available(iOS 14.0, *) {
            return locationManager.accuracyAuthorization == .fullAccuracy ? "precise" : "approximate"
        }
        return "precise"
    }

    private func buildPermissionPayload() -> [String: Any] {
        return [
            "permissionState": permissionStateString(),
            "accuracyLevel": accuracyLevelString(),
            "locationEnabled": CLLocationManager.locationServicesEnabled()
        ]
    }

    private func syncVehicleSuppressionState() {
        let active = vehicleSuppressed || motionVehicleActive
        BackgroundPedometerPlugin.setVehicleSuppressionActive(active)
    }

    private func startMotionActivityIfAvailable() {
        guard CMMotionActivityManager.isActivityAvailable() else { return }
        motionActivityManager.startActivityUpdates(to: .main) { [weak self] activity in
            guard let self = self, let act = activity else { return }
            let isVehicleOrBike = (act.automotive || act.cycling) && act.confidence != .low
            self.motionVehicleActive = isVehicleOrBike
            self.syncVehicleSuppressionState()
        }
    }

    private func stopTrackingInternal() {
        if isTracking {
            locationManager.stopUpdatingLocation()
            isTracking = false
        }
        if CMMotionActivityManager.isActivityAvailable() {
            motionActivityManager.stopActivityUpdates()
        }
        motionVehicleActive = false
        vehicleSuppressed = false
        BackgroundPedometerPlugin.setVehicleSuppressionActive(false)
    }

    @objc public func checkPermission(_ call: CAPPluginCall) {
        call.resolve(buildPermissionPayload())
    }

    @objc public func requestPrecisePermission(_ call: CAPPluginCall) {
        let perm = permissionStateString()
        if perm == "granted" {
            if #available(iOS 14.0, *), locationManager.accuracyAuthorization == .reducedAccuracy {
                locationManager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "PreciseStepCalibration") { [weak self] _ in
                    guard let self = self else { return }
                    call.resolve(self.buildPermissionPayload())
                }
                return
            }
            call.resolve(buildPermissionPayload())
            return
        }
        if perm == "denied" {
            call.resolve(buildPermissionPayload())
            return
        }
        pendingPermCall = call
        locationManager.requestWhenInUseAuthorization()
    }

    @objc public func startTracking(_ call: CAPPluginCall) {
        guard permissionStateString() == "granted" else {
            call.reject("未获得定位权限")
            return
        }
        guard CLLocationManager.locationServicesEnabled() else {
            call.reject("请先开启手机定位服务")
            return
        }
        locationManager.startUpdatingLocation()
        isTracking = true
        startMotionActivityIfAvailable()
        call.resolve(["started": true])
    }

    @objc public func stopTracking(_ call: CAPPluginCall) {
        stopTrackingInternal()
        call.resolve(["stopped": true])
    }

    @objc public func getStatus(_ call: CAPPluginCall) {
        var res = buildPermissionPayload()
        res["tracking"] = isTracking
        res["vehicleSuppressed"] = vehicleSuppressed || motionVehicleActive
        call.resolve(res)
    }

    // MARK: - CLLocationManagerDelegate

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if let call = pendingPermCall, permissionStateString() != "prompt" {
            pendingPermCall = nil
            call.resolve(buildPermissionPayload())
        }
    }

    public func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        if let call = pendingPermCall, status != .notDetermined {
            pendingPermCall = nil
            call.resolve(buildPermissionPayload())
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last else { return }
        let tsMs = loc.timestamp.timeIntervalSince1970 * 1000.0
        let accuracyM = loc.horizontalAccuracy >= 0 ? loc.horizontalAccuracy : 999.0
        let speedMps = loc.speed >= 0 ? loc.speed : -1.0

        if vehicleSuppressed && lastHighSpeedMs > 0 && tsMs - lastHighSpeedMs > 25_000 {
            vehicleSuppressed = false
            highSpeedSinceMs = 0
            lowSpeedSinceMs = 0
            syncVehicleSuppressionState()
        }

        if speedMps >= 0 && accuracyM <= 35 {
            if speedMps >= 4.8 {
                lastHighSpeedMs = tsMs
                lowSpeedSinceMs = 0
                if highSpeedSinceMs == 0 {
                    highSpeedSinceMs = tsMs
                } else if tsMs - highSpeedSinceMs >= 8000 {
                    vehicleSuppressed = true
                    syncVehicleSuppressionState()
                }
            } else if speedMps <= 2.5 {
                highSpeedSinceMs = 0
                if vehicleSuppressed {
                    if lowSpeedSinceMs == 0 {
                        lowSpeedSinceMs = tsMs
                    } else if tsMs - lowSpeedSinceMs >= 6000 {
                        vehicleSuppressed = false
                        lowSpeedSinceMs = 0
                        syncVehicleSuppressionState()
                    }
                }
            } else {
                lowSpeedSinceMs = 0
            }
        }

        var payload: [String: Any] = [
            "latitude": loc.coordinate.latitude,
            "longitude": loc.coordinate.longitude,
            "accuracyM": accuracyM,
            "timestampMs": tsMs,
            "provider": "corelocation",
            "accuracyLevel": accuracyLevelString(),
            "vehicleSuppressed": vehicleSuppressed || motionVehicleActive
        ]
        if speedMps >= 0 {
            payload["speedMps"] = speedMps
        }
        notifyListeners("locationUpdate", data: payload)
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let nsErr = error as NSError
        if nsErr.domain == kCLErrorDomain && nsErr.code == CLError.denied.rawValue {
            notifyListeners("locationError", data: ["message": "未获得定位权限，请在系统设置中允许精准定位"])
        }
    }
}
