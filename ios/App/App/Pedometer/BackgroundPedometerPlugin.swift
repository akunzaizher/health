import Foundation
import UIKit
import CoreMotion
import Capacitor

/**
 * Capacitor 原生后台计步插件（iOS）：
 * - 基于 Apple CoreMotion CMPedometer（M 系列运动协处理器硬件芯片）；
 * - 即使用户退回桌面、锁屏或彻底上滑关闭应用，协处理器仍在硬件层持续记录最近 7 天的步数；
 * - 每次启动、回到前台（didBecomeActive）、跨零点（significantTimeChange）或调用 start()/sync() 时，
 *   均通过串行同步后的 DispatchGroup 完整拉取近 7 天硬件步数并重建当日 startUpdates(from:) 实时流。
 */
@objc(BackgroundPedometerPlugin)
public class BackgroundPedometerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BackgroundPedometerPlugin"
    public let jsName = "BackgroundPedometer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calibrateTodaySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addCompensatedSteps", returnType: CAPPluginReturnPromise)
    ]

    private static var sVehicleSuppressed = false

    public static func setVehicleSuppressionActive(_ active: Bool) {
        sVehicleSuppressed = active
    }

    public static func isVehicleSuppressionActive() -> Bool {
        return sVehicleSuppressed
    }

    private let pedometer = CMPedometer()
    private let syncQueue = DispatchQueue(label: "com.vitallite.health.pedometer.sync")
    private let prefKey = "vitallite_ios_pedometer_enabled"
    private let calDayPrefKey = "vitallite_ios_pedometer_cal_day"
    private let calOffsetPrefKey = "vitallite_ios_pedometer_cal_offset"

    private var isLiveRunning = false
    private var liveStartDayKey: String = ""
    private var lastLiveTodaySteps: Int = 0

    override public func load() {
        super.load()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAppForegroundOrTimeChange),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAppForegroundOrTimeChange),
            name: UIApplication.significantTimeChangeNotification,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        pedometer.stopUpdates()
    }

    @objc private func handleAppForegroundOrTimeChange() {
        guard CMPedometer.isStepCountingAvailable(),
              isEnabledPref(),
              CMPedometer.authorizationStatus() == .authorized else {
            return
        }
        queryPastDaysSteps(days: 7) { [weak self] dailySteps, todaySteps, permissionState in
            guard let self = self, permissionState == "granted" else { return }
            self.startLiveUpdatesFromToday(initialTodaySteps: todaySteps)
            let todayKey = Self.makeDateKey(Date())
            self.notifyListeners("stepsUpdated", data: [
                "delta": 0,
                "todaySteps": todaySteps,
                "date": todayKey,
                "dailySteps": dailySteps,
                "cadenceSpm": 0,
                "activity": "idle"
            ])
        }
    }

    private static func makeDateKey(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar.current
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    private func isEnabledPref() -> Bool {
        return true
    }

    private func setEnabledPref(_ enabled: Bool) {
        UserDefaults.standard.set(true, forKey: prefKey)
    }

    private func calibrationOffset(for dayKey: String) -> Int {
        guard UserDefaults.standard.string(forKey: calDayPrefKey) == dayKey else {
            return 0
        }
        return UserDefaults.standard.integer(forKey: calOffsetPrefKey)
    }

    private func setCalibrationOffset(_ offset: Int, for dayKey: String) {
        UserDefaults.standard.set(dayKey, forKey: calDayPrefKey)
        UserDefaults.standard.set(offset, forKey: calOffsetPrefKey)
    }

    private func applyCalibration(rawSteps: Int, for dayKey: String) -> Int {
        return max(0, min(200_000, rawSteps + calibrationOffset(for: dayKey)))
    }

    private func currentPermissionString() -> String {
        switch CMPedometer.authorizationStatus() {
        case .authorized:
            return "granted"
        case .denied, .restricted:
            return "denied"
        case .notDetermined:
            return "prompt"
        @unknown default:
            return "prompt"
        }
    }

    private static func classifyActivity(cadenceSpm: Int) -> String {
        if cadenceSpm >= 145 { return "run" }
        if cadenceSpm >= 118 { return "brisk_walk" }
        if cadenceSpm >= 85 { return "walk" }
        if cadenceSpm > 0 { return "slow_walk" }
        return "idle"
    }

    @objc public func start(_ call: CAPPluginCall) {
        setEnabledPref(true)

        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve([
                "todaySteps": 0,
                "dailySteps": [:],
                "isRunning": false,
                "hardwareSupported": false,
                "permissionState": currentPermissionString(),
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }

        if CMPedometer.authorizationStatus() == .denied || CMPedometer.authorizationStatus() == .restricted {
            call.resolve([
                "todaySteps": 0,
                "dailySteps": [:],
                "isRunning": false,
                "hardwareSupported": true,
                "permissionState": "denied",
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }

        // 先拉取近 7 天硬件步数（首次调用同时触发系统 NSMotionUsageDescription 授权弹窗）
        queryPastDaysSteps(days: 7) { [weak self] dailySteps, todaySteps, permissionState in
            guard let self = self else { return }
            if permissionState == "granted" {
                self.startLiveUpdatesFromToday(initialTodaySteps: todaySteps)
            }
            call.resolve([
                "todaySteps": todaySteps,
                "dailySteps": dailySteps,
                "isRunning": permissionState == "granted",
                "hardwareSupported": true,
                "permissionState": permissionState,
                "sensorMode": "ios_cmpedometer"
            ])
        }
    }

    @objc public func stop(_ call: CAPPluginCall) {
        setEnabledPref(false)
        stopLiveUpdates()
        call.resolve(["stopped": true])
    }

    @objc public func sync(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve([
                "todaySteps": 0,
                "dailySteps": [:],
                "isRunning": false,
                "hardwareSupported": false,
                "permissionState": currentPermissionString(),
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }

        let auth = currentPermissionString()
        if auth == "denied" {
            call.resolve([
                "todaySteps": 0,
                "dailySteps": [:],
                "isRunning": false,
                "hardwareSupported": true,
                "permissionState": "denied",
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }

        queryPastDaysSteps(days: 7) { [weak self] dailySteps, todaySteps, permissionState in
            guard let self = self else { return }
            // 后台挂起或跨零点后原 CMPedometer 回调流可能停滞，因此每次 sync 均无条件重建当日实时监听
            if permissionState == "granted" && self.isEnabledPref() {
                self.startLiveUpdatesFromToday(initialTodaySteps: todaySteps)
            }
            call.resolve([
                "todaySteps": todaySteps,
                "dailySteps": dailySteps,
                "isRunning": self.isEnabledPref() && permissionState == "granted",
                "hardwareSupported": true,
                "permissionState": permissionState,
                "sensorMode": "ios_cmpedometer"
            ])
        }
    }

    @objc public func getStatus(_ call: CAPPluginCall) {
        let supported = CMPedometer.isStepCountingAvailable()
        let perm = currentPermissionString()
        if supported && perm == "granted" {
            queryPastDaysSteps(days: 7) { [weak self] dailySteps, todaySteps, permissionState in
                guard let self = self else { return }
                call.resolve([
                    "todaySteps": todaySteps,
                    "dailySteps": dailySteps,
                    "isRunning": self.isEnabledPref() && permissionState == "granted",
                    "hardwareSupported": true,
                    "permissionState": permissionState,
                    "sensorMode": "ios_cmpedometer"
                ])
            }
        } else {
            call.resolve([
                "todaySteps": 0,
                "dailySteps": [:],
                "isRunning": false,
                "hardwareSupported": supported,
                "permissionState": perm,
                "sensorMode": "ios_cmpedometer"
            ])
        }
    }

    @objc public func calibrateTodaySteps(_ call: CAPPluginCall) {
        let targetSteps = max(0, min(200_000, call.getInt("steps") ?? 0))
        let now = Date()
        let cal = Calendar.current
        let startOfToday = cal.startOfDay(for: now)
        let todayKey = Self.makeDateKey(now)

        guard CMPedometer.isStepCountingAvailable(),
              CMPedometer.authorizationStatus() == .authorized else {
            setCalibrationOffset(targetSteps, for: todayKey)
            call.resolve([
                "todaySteps": targetSteps,
                "dailySteps": [todayKey: targetSteps],
                "isRunning": false,
                "hardwareSupported": CMPedometer.isStepCountingAvailable(),
                "permissionState": currentPermissionString(),
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }

        pedometer.queryPedometerData(from: startOfToday, to: now) { [weak self] data, _ in
            guard let self = self else { return }
            let rawToday = max(0, data?.numberOfSteps.intValue ?? 0)
            self.setCalibrationOffset(targetSteps - rawToday, for: todayKey)
            self.queryPastDaysSteps(days: 7) { dailySteps, todaySteps, permissionState in
                if permissionState == "granted" && self.isEnabledPref() {
                    self.startLiveUpdatesFromToday(initialTodaySteps: todaySteps)
                }
                call.resolve([
                    "todaySteps": todaySteps,
                    "dailySteps": dailySteps,
                    "isRunning": self.isEnabledPref() && permissionState == "granted",
                    "hardwareSupported": true,
                    "permissionState": permissionState,
                    "sensorMode": "ios_cmpedometer"
                ])
            }
        }
    }

    @objc public func addCompensatedSteps(_ call: CAPPluginCall) {
        let delta = max(0, min(2000, call.getInt("delta") ?? 0))
        let now = Date()
        let todayKey = Self.makeDateKey(now)
        if delta > 0 {
            let nextOffset = calibrationOffset(for: todayKey) + delta
            setCalibrationOffset(nextOffset, for: todayKey)
        }
        guard CMPedometer.isStepCountingAvailable(),
              CMPedometer.authorizationStatus() == .authorized else {
            let cur = max(0, lastLiveTodaySteps + delta)
            lastLiveTodaySteps = cur
            call.resolve([
                "todaySteps": cur,
                "dailySteps": [todayKey: cur],
                "isRunning": false,
                "hardwareSupported": CMPedometer.isStepCountingAvailable(),
                "permissionState": currentPermissionString(),
                "sensorMode": "ios_cmpedometer"
            ])
            return
        }
        queryPastDaysSteps(days: 7) { [weak self] dailySteps, todaySteps, permissionState in
            guard let self = self else { return }
            call.resolve([
                "todaySteps": todaySteps,
                "dailySteps": dailySteps,
                "isRunning": self.isEnabledPref() && permissionState == "granted",
                "hardwareSupported": true,
                "permissionState": permissionState,
                "sensorMode": "ios_cmpedometer"
            ])
        }
    }

    private func startLiveUpdatesFromToday(initialTodaySteps: Int) {
        let now = Date()
        let cal = Calendar.current
        let startOfToday = cal.startOfDay(for: now)
        let todayKey = Self.makeDateKey(now)

        syncQueue.async { [weak self] in
            guard let self = self else { return }
            self.pedometer.stopUpdates()
            self.isLiveRunning = true
            self.liveStartDayKey = todayKey
            self.lastLiveTodaySteps = initialTodaySteps

            self.pedometer.startUpdates(from: startOfToday) { [weak self] data, error in
                guard let self = self, error == nil, let pedometerData = data else { return }

                self.syncQueue.async {
                    let eventDate = Date()
                    let currentDayKey = Self.makeDateKey(eventDate)
                    if currentDayKey != self.liveStartDayKey {
                        // 跨零点自动切换到新的一天起点，避免把昨日步数叠加进新的一天
                        self.startLiveUpdatesFromToday(initialTodaySteps: 0)
                        return
                    }

                    let rawToday = max(0, pedometerData.numberOfSteps.intValue)
                    if Self.isVehicleSuppressionActive() {
                        // 乘车/骑行抑制状态：暂缓推送实时步数变化
                        return
                    }
                    let totalToday = self.applyCalibration(rawSteps: rawToday, for: currentDayKey)
                    let delta = max(0, totalToday - self.lastLiveTodaySteps)
                    self.lastLiveTodaySteps = max(self.lastLiveTodaySteps, totalToday)

                    let cadenceSpm: Int
                    if let cadencePerSec = pedometerData.currentCadence?.doubleValue,
                       cadencePerSec.isFinite && cadencePerSec > 0 {
                        cadenceSpm = min(240, Int(round(cadencePerSec * 60.0)))
                    } else {
                        cadenceSpm = delta > 0 ? 95 : 0
                    }

                    let activity = Self.classifyActivity(cadenceSpm: cadenceSpm)
                    DispatchQueue.main.async {
                        self.notifyListeners("stepsUpdated", data: [
                            "delta": delta,
                            "todaySteps": totalToday,
                            "date": currentDayKey,
                            "cadenceSpm": cadenceSpm,
                            "activity": activity
                        ])
                    }
                }
            }
        }
    }

    private func stopLiveUpdates() {
        syncQueue.async { [weak self] in
            guard let self = self else { return }
            self.pedometer.stopUpdates()
            self.isLiveRunning = false
        }
    }

    private func queryPastDaysSteps(
        days: Int,
        completion: @escaping ([String: Int], Int, String) -> Void
    ) {
        let cal = Calendar.current
        let now = Date()
        let startOfToday = cal.startOfDay(for: now)
        let todayKey = Self.makeDateKey(now)

        let group = DispatchGroup()
        var dailySteps: [String: Int] = [:]
        var deniedDetected = false

        for offset in 0..<max(1, min(7, days)) {
            guard let dayStart = cal.date(byAdding: .day, value: -offset, to: startOfToday) else {
                continue
            }
            let dayEnd: Date
            if offset == 0 {
                dayEnd = now
            } else {
                dayEnd = cal.date(byAdding: .day, value: 1, to: dayStart) ?? now
            }
            let key = Self.makeDateKey(dayStart)

            group.enter()
            pedometer.queryPedometerData(from: dayStart, to: dayEnd) { [weak self] data, error in
                guard let self = self else {
                    group.leave()
                    return
                }
                self.syncQueue.async {
                    defer { group.leave() }
                    if let nsErr = error as NSError?,
                       nsErr.domain == CMErrorDomain,
                       nsErr.code == Int(CMErrorMotionActivityNotAuthorized.rawValue) {
                        deniedDetected = true
                        return
                    }
                    let rawSteps = max(0, data?.numberOfSteps.intValue ?? 0)
                    let adjusted = (key == todayKey)
                        ? self.applyCalibration(rawSteps: rawSteps, for: key)
                        : min(200_000, rawSteps)
                    if adjusted > 0 {
                        dailySteps[key] = adjusted
                    }
                }
            }
        }

        group.notify(queue: syncQueue) {
            let perm: String
            if deniedDetected || CMPedometer.authorizationStatus() == .denied || CMPedometer.authorizationStatus() == .restricted {
                perm = "denied"
            } else if CMPedometer.authorizationStatus() == .authorized {
                perm = "granted"
            } else {
                perm = "prompt"
            }
            let todayTotal = dailySteps[todayKey] ?? 0
            DispatchQueue.main.async {
                completion(dailySteps, todayTotal, perm)
            }
        }
    }
}
