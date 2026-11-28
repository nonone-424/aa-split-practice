import UIKit
import Capacitor
import Vision
import WebKit

/// Reads the printed text on a receipt with the on-device Vision framework.
/// Everything stays on the phone: no network, no API key.
@objc(ReceiptOcrPlugin)
public class ReceiptOcrPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReceiptOcrPlugin"
    public let jsName = "ReceiptOcr"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise)
    ]

    @objc func recognize(_ call: CAPPluginCall) {
        guard let dataUrl = call.getString("dataUrl"),
              let comma = dataUrl.firstIndex(of: ","),
              let data = Data(base64Encoded: String(dataUrl[dataUrl.index(after: comma)...])),
              let image = UIImage(data: data),
              let cgImage = image.cgImage else {
            call.reject("Could not read that photo")
            return
        }

        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = true
            // Chinese receipts are common here, so ask Vision for them as well.
            request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US", "ms-MY"]
            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
            do {
                try handler.perform([request])
                let lines: [[String: Any]] = (request.results ?? []).compactMap { observation in
                    guard let candidate = observation.topCandidates(1).first else { return nil }
                    let box = observation.boundingBox
                    return [
                        "text": candidate.string,
                        "confidence": Double(candidate.confidence),
                        "x": Double(box.minX),
                        "y": Double(box.minY),
                        "w": Double(box.width),
                        "h": Double(box.height)
                    ]
                }
                DispatchQueue.main.async {
                    call.resolve(["lines": lines])
                }
            } catch {
                DispatchQueue.main.async {
                    call.reject("Text recognition failed", nil, error)
                }
            }
        }
    }
}

/// The bridge is created in code, so register the local plugin here instead of
/// shipping it as a separate npm package.
class ReceiptBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ReceiptOcrPlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ReceiptBridgeViewController()
        window?.makeKeyAndVisible()

        openInvitation(connectionOptions.urlContexts.first?.url)
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if openInvitation(URLContexts.first?.url) { return }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    @discardableResult
    private func openInvitation(_ url: URL?) -> Bool {
        guard let url, url.scheme == "tablesplit", url.host == "join",
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let code = parts.queryItems?.first(where: { $0.name == "room" })?.value,
              code.range(of: "^[A-F0-9]{8}$", options: .regularExpression) != nil,
              let fragment = parts.fragment,
              fragment.range(of: "^invite=[a-f0-9]{48}$", options: .regularExpression) != nil,
              let target = URL(string: "capacitor://localhost/?join=\(code)#\(fragment)"),
              let controller = window?.rootViewController as? ReceiptBridgeViewController else { return false }
        controller.loadViewIfNeeded()
        controller.webView?.load(URLRequest(url: target))
        return true
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
