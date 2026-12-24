import UIKit
import WebKit
import Capacitor

open class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BackgroundPedometerPlugin())
        bridge?.registerPluginInstance(BleScalePlugin())
        bridge?.registerPluginInstance(PreciseLocationPlugin())
    }

    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        syncDisplayRefreshRate()
    }

    private func syncDisplayRefreshRate() {
        webView?.scrollView.decelerationRate = .normal
        let maxFps = max(60, UIScreen.main.maximumFramesPerSecond)
        webView?.evaluateJavaScript("window.__VL_DISPLAY_HZ__=\(maxFps);", completionHandler: nil)
    }
}
