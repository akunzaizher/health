import Foundation
import CoreMotion
import Capacitor

/**
 * Capacitor 原生后台计步插件（iOS）：
 * - 基于 Apple CoreMotion CMPedometer（M 系列运动协处理器硬件芯片）；
 * - 即使用户退回桌面、锁屏或彻底上滑关闭应用，协处理器仍在硬件层持续记录最近 7 天的步数；
 * - 每次启动或回到前台调用 start() / sync() 时，自动查询并同步今日与近 7 天全部硬件步数，
 *   同时通过 startUpdates(from:) 实时推送步数与步频到前端。
 */
@objc(BackgroundPedometerPlugin)
public class BackgroundPedometerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BackgroundPedometerPlugin"
    public let jsName = "BackgroundPedometer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise)
    ]

    private let pedometer = CMPedometer()
    private let syncQueue = DispatchQueue(label: "com.vitallite.health.pedometer.sync")
    private let prefKey = "vitallite_ios_pedometer_enabled"

    private var isLiveRunning = false
    private var liveStartDayKey: String = ""
    private var lastLiveTodaySteps: Int = 0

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
            if permissionState == "granted" && self.isEnabledPref() && !self.isLiveRunning {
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

    private func startLiveUpdatesFromToday(initialTodaySteps: Int) {
        let now = Date()
        let cal = Calendar.current
        let startOfToday = cal.startOfDay(for: now)
        let todayKey = Self.makeDateKey(now)

        pedometer.stopUpdates()
        isLiveRunning = true
        liveStartDayKey = todayKey
        lastLiveTodaySteps = initialTodaySteps

        pedometer.startUpdates(from: startOfToday) { [weak self] data, error in
            guard let self = self, error == nil, let pedometerData = data else { return }

            let eventDate = Date()
            let currentDayKey = Self.makeDateKey(eventDate)
            if currentDayKey != self.liveStartDayKey {
                // 跨零点自动切换到新的一天起点，避免把昨日步数叠加进新的一天
                self.startLiveUpdatesFromToday(initialTodaySteps: 0)
                return
            }

            let totalToday = max(0, pedometerData.numberOfSteps.intValue)
            let delta = max(0, totalToday - self.lastLiveTodaySteps)
            self.lastLiveTodaySteps = max(self.lastLiveTodaySteps, totalToday)

            let cadenceSpm: Int
            if let cadencePerSec = pedometerData.currentCadence?.doubleValue, cadencePerSec.isFinite && cadencePerSec > 0 {
                cadenceSpm = min(240, Int(round(cadencePerSec * 60.0)))
            } else {
                cadenceSpm = delta > 0 ? 95 : 0
            }

            let activity = Self.classifyActivity(cadenceSpm: cadenceSpm)
            self.notifyListeners("stepsUpdated", data: [
                "delta": delta,
                "todaySteps": totalToday,
                "date": currentDayKey,
                "cadenceSpm": cadenceSpm,
                "activity": activity
            ])
        }
    }

    private func stopLiveUpdates() {
        pedometer.stopUpdates()
        isLiveRunning = false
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
                defer { group.leave() }
                guard let self = self else { return }
                self.syncQueue.async {
                    if let nsErr = error as NSError?,
                       nsErr.domain == CMErrorDomain,
                       nsErr.code == Int(CMErrorMotionActivityNotAuthorized.rawValue) {
                        deniedDetected = true
                        return
                    }
                    if let steps = data?.numberOfSteps.intValue, steps > 0 {
                        dailySteps[key] = min(200_000, steps)
                    }
                }
            }
        }

        group.notify(queue: syncQueue) { [weak self] in
            guard let self = self else { return }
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
