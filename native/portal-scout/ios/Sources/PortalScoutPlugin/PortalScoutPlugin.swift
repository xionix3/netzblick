import Foundation
import Capacitor
import UIKit
import WebKit

/// Portal erkunden: zeigt die Seite eines Netzbetreibers in einem eigenen Fenster über der App. Die Testerin meldet
/// sich dort selbst an, direkt beim Netzbetreiber. Ein eingeschleustes Skript (src/erkundung.js) notiert, wie das
/// Portal seine Daten holt (Adressen, Feldnamen, Art der Werte) und ersetzt alle Inhalte schon in der Seite.
/// Netzblick liest keine Eingaben und kein Passwort. Das Fenster hat einen eigenen, flüchtigen Speicher: Cookies und
/// Daten des Portals sind weg, sobald es geschlossen wird. Gleiche Schnittstelle wie PortalScoutPlugin.java.
@objc(PortalScoutPlugin)
public class PortalScoutPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PortalScoutPlugin"
    public let jsName = "PortalScout"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    private var pending: CAPPluginCall?

    @objc func open(_ call: CAPPluginCall) {
        let address = call.getString("url") ?? ""
        let script = call.getString("script") ?? ""
        let title = call.getString("title") ?? "Portal"
        let done = call.getString("done") ?? "Fertig"
        guard address.hasPrefix("https://"), let url = URL(string: address) else {
            call.reject("Nur https-Adressen")
            return
        }
        if pending != nil {
            call.reject("Das Fenster ist schon offen")
            return
        }
        call.keepAlive = true
        pending = call
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                self.pending = nil
                call.keepAlive = false
                call.reject("Das Fenster konnte nicht geöffnet werden")
                return
            }
            let window = ScoutViewController(url: url, script: script, title: title, done: done) { [weak self] records, nav in
                guard let self = self, let call = self.pending else { return }
                self.pending = nil
                call.keepAlive = false
                call.resolve(["records": records, "nav": nav])
            }
            window.modalPresentationStyle = .fullScreen
            host.present(window, animated: true)
        }
    }
}

/// Nimmt die fertigen, schon bereinigten Einträge des Skripts entgegen, ohne das Fenster festzuhalten
private final class ScoutMessages: NSObject, WKScriptMessageHandler {
    weak var owner: ScoutViewController?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if let json = message.body as? String { owner?.addRecord(json) }
    }
}

final class ScoutViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private static let maxRecords = 600
    private static let maxRecordChars = 80000
    private static let handlerName = "netzblickScout"

    private let startUrl: URL
    private let script: String
    private let barTitle: String
    private let doneTitle: String
    private let completion: ([String], [String]) -> Void

    private var web: WKWebView?
    private let progress = UIProgressView(progressViewStyle: .bar)
    private var progressWatch: NSKeyValueObservation?
    private var records: [String] = []
    private var nav: [String] = []
    private var finishing = false
    private var closed = false

    init(url: URL, script: String, title: String, done: String, completion: @escaping ([String], [String]) -> Void) {
        self.startUrl = url
        self.script = script
        self.barTitle = title
        self.doneTitle = done
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("nicht aus einem Storyboard")
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    func addRecord(_ json: String) {
        if json.count > ScoutViewController.maxRecordChars || records.count >= ScoutViewController.maxRecords { return }
        records.append(json)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let dark = UIColor(red: 0x14 / 255.0, green: 0x20 / 255.0, blue: 0x2E / 255.0, alpha: 1)
        view.backgroundColor = dark

        let bar = UIStackView()
        bar.axis = .horizontal
        bar.alignment = .center
        bar.spacing = 12
        bar.isLayoutMarginsRelativeArrangement = true
        bar.layoutMargins = UIEdgeInsets(top: 6, left: 12, bottom: 6, right: 12)
        bar.translatesAutoresizingMaskIntoConstraints = false
        let label = UILabel()
        label.text = barTitle
        label.textColor = .white
        label.font = .systemFont(ofSize: 15)
        label.numberOfLines = 2
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let button = UIButton(type: .system)
        button.setTitle(doneTitle, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        button.setTitleColor(dark, for: .normal)
        button.backgroundColor = .white
        button.layer.cornerRadius = 8
        button.contentEdgeInsets = UIEdgeInsets(top: 8, left: 14, bottom: 8, right: 14)
        button.setContentCompressionResistancePriority(.required, for: .horizontal)
        button.addTarget(self, action: #selector(finish), for: .touchUpInside)
        bar.addArrangedSubview(label)
        bar.addArrangedSubview(button)
        view.addSubview(bar)

        progress.translatesAutoresizingMaskIntoConstraints = false
        progress.trackTintColor = dark
        view.addSubview(progress)

        // flüchtiger Speicher nur für dieses Fenster: getrennt von Netzblick, nach dem Schließen weg
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let messages = ScoutMessages()
        messages.owner = self
        config.userContentController.add(messages, name: ScoutViewController.handlerName)
        // Das Skript läuft vor den Skripten des Portals und erwartet die Brücke unter dem Namen NetzblickScout
        let bridge = "window.NetzblickScout={record:function(j){try{window.webkit.messageHandlers."
            + ScoutViewController.handlerName + ".postMessage(String(j))}catch(e){}}};\n"
        config.userContentController.addUserScript(WKUserScript(source: bridge + script, injectionTime: .atDocumentStart, forMainFrameOnly: false))

        let web = WKWebView(frame: .zero, configuration: config)
        web.translatesAutoresizingMaskIntoConstraints = false
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.backgroundColor = .white
        view.addSubview(web)
        self.web = web
        progressWatch = web.observe(\.estimatedProgress, options: [.new]) { [weak self] view, _ in
            guard let self = self else { return }
            self.progress.progress = Float(view.estimatedProgress)
            self.progress.isHidden = view.estimatedProgress >= 1
        }

        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: safe.topAnchor),
            bar.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            progress.topAnchor.constraint(equalTo: bar.bottomAnchor),
            progress.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: progress.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        web.load(URLRequest(url: startUrl))
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if let u = webView.url?.absoluteString, nav.count < 200 { nav.append(u) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // nur Webseiten; mailto:, tel: und App-Links bleiben hier wirkungslos
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        decisionHandler(scheme == "https" || scheme == "http" || scheme == "about" || scheme == "blob" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // Download im Portal (CSV-Export): nur festhalten, dass und als was er angeboten wird. Geladen wird nichts.
        let response = navigationResponse.response
        var disposition = ""
        if let http = response as? HTTPURLResponse {
            disposition = (http.value(forHTTPHeaderField: "Content-Disposition") ?? "")
        }
        let attachment = disposition.lowercased().hasPrefix("attachment")
        if navigationResponse.isForMainFrame && (attachment || !navigationResponse.canShowMIMEType) {
            let masked = disposition.replacingOccurrences(of: "[0-9]", with: "9", options: .regularExpression)
            let entry: [String: Any] = [
                "kind": "download",
                "url": response.url?.absoluteString ?? "",
                "type": response.mimeType ?? "",
                "size": response.expectedContentLength,
                "disposition": masked
            ]
            if let data = try? JSONSerialization.data(withJSONObject: entry), let json = String(data: data, encoding: .utf8) {
                addRecord(json)
            }
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    /// Links, die ein neues Fenster wollen, bleiben in diesem Fenster
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" {
            webView.load(navigationAction.request)
        }
        return nil
    }

    // MARK: Fertig

    /// Fertig: die Seite ihren Stand festhalten lassen, dann schließen
    @objc private func finish() {
        if finishing { return }
        finishing = true
        guard let web = web else { close(); return }
        web.evaluateJavaScript("(function(){try{return window.__nbScoutFlush?String(window.__nbScoutFlush()):'none'}catch(e){return 'err'}})()") { [weak self] _, _ in
            // Einträge aus dem Abschluss kommen als Nachrichten nach
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self?.close() }
        }
        // falls die Seite nicht antwortet
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in self?.close() }
    }

    private func close() {
        if closed { return }
        closed = true
        progressWatch = nil
        if let web = web {
            web.stopLoading()
            web.navigationDelegate = nil
            web.uiDelegate = nil
            web.configuration.userContentController.removeScriptMessageHandler(forName: ScoutViewController.handlerName)
            web.configuration.userContentController.removeAllUserScripts()
        }
        let recs = records
        let pages = nav
        records = []
        nav = []
        dismiss(animated: true) { [completion] in
            completion(recs, pages)
        }
        web = nil
    }
}
