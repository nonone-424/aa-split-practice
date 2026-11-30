import UIKit
import Capacitor
import Vision
import CoreImage
import WebKit
import Photos

/// Reads the printed text on a receipt with the on-device Vision framework.
/// Everything stays on the phone: no network, no API key.
@objc(ReceiptOcrPlugin)
public class ReceiptOcrPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReceiptOcrPlugin"
    public let jsName = "ReceiptOcr"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readQr", returnType: CAPPluginReturnPromise)
    ]

    private func imageFromCall(_ call: CAPPluginCall) -> UIImage? {
        guard let url = call.getString("dataUrl"), let comma = url.firstIndex(of: ","),
              let data = Data(base64Encoded: String(url[url.index(after: comma)...])) else { return nil }
        return UIImage(data: data)
    }

    @objc func saveImage(_ call: CAPPluginCall) {
        guard let image = imageFromCall(call) else { call.reject("Invalid image"); return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else { call.reject("Photo access denied"); return }
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.creationRequestForAsset(from: image) }) { success, error in
                if success { call.resolve() } else { call.reject("Could not save image", nil, error) }
            }
        }
    }

    @objc func readQr(_ call: CAPPluginCall) {
        guard let image = imageFromCall(call)?.cgImage else { call.reject("Invalid image"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNDetectBarcodesRequest()
            request.symbologies = [.qr]
            do {
                try VNImageRequestHandler(cgImage: image).perform([request])
                guard let payload = request.results?.first?.payloadStringValue else { call.reject("No QR found"); return }
                call.resolve(["value": payload])
            } catch { call.reject("Could not read QR", nil, error) }
        }
    }

    private static let ciContext = CIContext(options: [.useSoftwareRenderer: false])

    /// Thermal receipts are low contrast and small; upscale, grey out the paper
    /// tint and lift the contrast before Vision sees them.
    static func enhance(_ cgImage: CGImage) -> CGImage? {
        var image = CIImage(cgImage: cgImage)
        let targetWidth: CGFloat = 1800
        let scale = max(1, targetWidth / image.extent.width)
        if scale > 1 {
            image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        }
        let controls = CIFilter(name: "CIColorControls", parameters: [
            kCIInputImageKey: image,
            kCIInputSaturationKey: 0,
            kCIInputContrastKey: 1.3,
            kCIInputBrightnessKey: 0.02
        ])?.outputImage ?? image
        let sharpened = CIFilter(name: "CISharpenLuminance", parameters: [
            kCIInputImageKey: controls,
            kCIInputSharpnessKey: 0.4
        ])?.outputImage ?? controls
        return ciContext.createCGImage(sharpened, from: sharpened.extent)
    }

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
            // Small thermal print is often missed at the default floor.
            request.minimumTextHeight = 0.006
            // Chinese receipts are common here, so ask Vision for them as well.
            request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US", "ms-MY"]
            let prepared = ReceiptOcrPlugin.enhance(cgImage) ?? cgImage
            let handler = VNImageRequestHandler(cgImage: prepared, options: [:])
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
