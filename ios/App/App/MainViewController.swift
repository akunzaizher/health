import UIKit
import Capacitor

open class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BackgroundPedometerPlugin())
    }
}
