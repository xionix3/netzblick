import Foundation
import Capacitor
import UIKit
import WebKit

/// Portal erkunden: zeigt die Seite eines Netzbetreibers in einem eigenen Fenster über der App. Die Testerin meldet
/// sich dort selbst an, direkt beim Netzbetreiber. Ein eingeschleustes Skript (src/erkundung.js) notiert, wie das
/// Portal seine Daten holt (Adressen, Feldnamen, Art der Werte) und ersetzt alle Inhalte schon in der Seite.
/// Netzblick liest keine Eingaben und kein Passwort. Das Fenster hat einen eigenen, flüchtigen Speicher: Cookies und
/// Daten des Portals sind weg, sobald es geschlossen wird. Gleiche Schnittstelle wie PortalScoutPlugin.java.
///
/// Dasselbe Fenster dient auch dazu, die Datei mit den Messwerten zu holen (files: true): Man meldet sich an und lädt
/// herunter wie im Browser, die Datei geht gleich an Netzblick. Notiert wird dabei nichts.
@objc(PortalScoutPlugin)
public class PortalScoutPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PortalScoutPlugin"
    public let jsName = "PortalScout"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]

    private var pending: CAPPluginCall?
    private weak var shown: ScoutViewController?

    /// Nur verschlüsselt. Zum Testen darf der Entwicklungsstand auch eine Seite auf dem Gerät selbst öffnen.
    private static func allowed(_ address: String) -> Bool {
        #if DEBUG
        if address.hasPrefix("http://127.0.0.1:") { return true }
        #endif
        return address.hasPrefix("https://")
    }

    /// Das Fenster von Netzblick aus schließen, wie „Fertig“
    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.shown?.finish()
            call.resolve()
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        let address = call.getString("url") ?? ""
        let script = call.getString("script") ?? ""
        let title = call.getString("title") ?? "Portal"
        let done = call.getString("done") ?? "Fertig"
        let files = (call.getBool("files") ?? false)
            ? ScoutTexts(got: call.getString("got") ?? "", busy: call.getString("busy") ?? "", fail: call.getString("fail") ?? "") : nil
        guard PortalScoutPlugin.allowed(address), let url = URL(string: address) else {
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
            let window = ScoutViewController(url: url, script: script, title: title, done: done, files: files) { [weak self] result in
                guard let self = self, let call = self.pending else { return }
                self.pending = nil
                call.keepAlive = false
                if files != nil {
                    call.resolve(["files": result.files.map { ["name": $0.name, "data": $0.data.base64EncodedString()] }])
                } else {
                    call.resolve(["records": result.records, "nav": result.nav])
                }
            }
            self.shown = window
            window.modalPresentationStyle = .fullScreen
            host.present(window, animated: true)
        }
    }
}

/// Texte für die Leiste, wenn das Fenster eine Datei holen soll. {n} = Zahl der Dateien
struct ScoutTexts {
    let got: String
    let busy: String
    let fail: String
}

struct ScoutFile {
    let name: String
    let data: Data
}

struct ScoutResult {
    var records: [String] = []
    var nav: [String] = []
    var files: [ScoutFile] = []
}

/// Nimmt die fertigen, schon bereinigten Einträge des Skripts entgegen, ohne das Fenster festzuhalten
private final class ScoutMessages: NSObject, WKScriptMessageHandler {
    weak var owner: ScoutViewController?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if let json = message.body as? String { owner?.addRecord(json) }
    }
}

final class ScoutViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private static let maxRecords = 600
    private static let maxRecordChars = 80000
    private static let handlerName = "netzblickScout"
    /// Größer ist kein Lastprofil
    private static let maxFile = 20 * 1024 * 1024
    private static let maxAll = 40 * 1024 * 1024
    private static let maxCount = 24
    /// So lange darf eine Datei nach „Fertig“ noch fertig laden
    private static let waitForFiles: TimeInterval = 20
    /// Tabellen lädt das Fenster immer herunter. iOS würde Excel-Dateien sonst nur anzeigen.
    private static let tableTypes: Set<String> = [
        "text/csv", "text/x-csv", "text/comma-separated-values", "text/tab-separated-values", "application/csv", "application/x-csv",
        "application/vnd.ms-excel", "application/msexcel", "application/x-msexcel", "application/zip", "application/x-zip-compressed",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ]

    private let startUrl: URL
    private let script: String
    private let barTitle: String
    private let doneTitle: String
    private let texts: ScoutTexts?
    private let completion: (ScoutResult) -> Void

    private var web: WKWebView?
    private let progress = UIProgressView(progressViewStyle: .bar)
    private var progressWatch: NSKeyValueObservation?
    private var records: [String] = []
    private var nav: [String] = []
    private var finishing = false
    private var closed = false
    private let label = UILabel()
    private let host = UILabel()

    private struct Running {
        let download: WKDownload
        var name = ""
        var file: URL?
    }
    private var running: [ObjectIdentifier: Running] = [:]
    private var files: [ScoutFile] = []
    private var lastFailed = false
    /// Rückfrage des Portals, auf die noch niemand geantwortet hat. WebKit verlangt immer eine Antwort.
    private var openQuestion: ((Bool) -> Void)?
    /// Ablage nur für die Dauer des Downloads
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("portal-\(UUID().uuidString)", isDirectory: true)

    init(url: URL, script: String, title: String, done: String, files: ScoutTexts?, completion: @escaping (ScoutResult) -> Void) {
        self.startUrl = url
        self.script = script
        self.barTitle = title
        self.doneTitle = done
        self.texts = files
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
        label.text = barTitle
        label.textColor = .white
        label.font = .systemFont(ofSize: texts == nil ? 15 : 14) // mit dem Weg zur Datei wird es länger
        label.numberOfLines = 5
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        // auf welcher Seite man gerade ist: wer sein Passwort eingibt, soll das sehen
        host.textColor = UIColor(red: 0xB8 / 255.0, green: 0xC7 / 255.0, blue: 0xD9 / 255.0, alpha: 1)
        host.font = .systemFont(ofSize: 12)
        host.lineBreakMode = .byTruncatingHead
        host.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        showHost(startUrl)
        let lines = UIStackView(arrangedSubviews: [label, host])
        lines.axis = .vertical
        lines.spacing = 1
        let button = UIButton(type: .system)
        button.setTitle(doneTitle, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        button.setTitleColor(dark, for: .normal)
        button.backgroundColor = .white
        button.layer.cornerRadius = 8
        button.contentEdgeInsets = UIEdgeInsets(top: 8, left: 14, bottom: 8, right: 14)
        button.setContentCompressionResistancePriority(.required, for: .horizontal)
        // den freien Platz bekommt der Text, nicht der Knopf
        button.setContentHuggingPriority(.required, for: .horizontal)
        for text in [label, host] { text.setContentHuggingPriority(UILayoutPriority(1), for: .horizontal) }
        button.addTarget(self, action: #selector(finish), for: .touchUpInside)
        bar.addArrangedSubview(lines)
        bar.addArrangedSubview(button)
        view.addSubview(bar)

        progress.translatesAutoresizingMaskIntoConstraints = false
        progress.trackTintColor = dark
        view.addSubview(progress)

        // flüchtiger Speicher nur für dieses Fenster: getrennt von Netzblick, nach dem Schließen weg
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        var bridge = ""
        if texts == nil {
            let messages = ScoutMessages()
            messages.owner = self
            config.userContentController.add(messages, name: ScoutViewController.handlerName)
            // Das Skript läuft vor den Skripten des Portals und erwartet die Brücke unter dem Namen NetzblickScout
            bridge = "window.NetzblickScout={record:function(j){try{window.webkit.messageHandlers."
                + ScoutViewController.handlerName + ".postMessage(String(j))}catch(e){}}};\n"
        }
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

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if let url = webView.url { showHost(url) }
    }

    private func showHost(_ url: URL) {
        let name = url.host ?? ""
        host.text = url.scheme == "https" || url.scheme == nil ? name : "\(url.scheme ?? "")://\(name)"
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if texts != nil && navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        // nur Webseiten; mailto:, tel: und App-Links bleiben hier wirkungslos
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        decisionHandler(scheme == "https" || scheme == "http" || scheme == "about" || scheme == "blob" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let response = navigationResponse.response
        var disposition = ""
        if let http = response as? HTTPURLResponse {
            disposition = (http.value(forHTTPHeaderField: "Content-Disposition") ?? "")
        }
        let attachment = disposition.lowercased().hasPrefix("attachment")
        if texts != nil {
            let table = ScoutViewController.tableTypes.contains((response.mimeType ?? "").lowercased())
            decisionHandler(attachment || table || !navigationResponse.canShowMIMEType ? .download : .allow)
            return
        }
        // Portal erkunden: nur festhalten, dass und als was ein Download angeboten wird. Geladen wird nichts.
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

    // MARK: Rückfragen des Portals

    // Ohne diese beiden zeigt iOS nichts an, und jede Rückfrage („Wirklich exportieren?“) gilt als „Nein“.
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        ask(message, from: frame, cancel: nil) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        ask(message, from: frame, cancel: "Abbrechen", then: completionHandler)
    }

    private func ask(_ message: String, from frame: WKFrameInfo, cancel: String?, then answer: @escaping (Bool) -> Void) {
        if closed || presentedViewController != nil { answer(false); return }
        openQuestion = answer
        let reply: (Bool) -> Void = { [weak self] yes in
            guard let self = self, self.openQuestion != nil else { return } // beim Schließen schon beantwortet
            self.openQuestion = nil
            answer(yes)
        }
        let alert = UIAlertController(title: frame.securityOrigin.host, message: message, preferredStyle: .alert)
        if let cancel = cancel { alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in reply(false) }) }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in reply(true) })
        present(alert, animated: true)
    }

    // MARK: Datei holen

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        start(download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        start(download)
    }

    private func start(_ download: WKDownload) {
        download.delegate = self
        running[ObjectIdentifier(download)] = Running(download: download)
        lastFailed = false
        tell()
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let key = ObjectIdentifier(download)
        let small = response.expectedContentLength <= Int64(ScoutViewController.maxFile)
        guard running[key] != nil, small, files.count < ScoutViewController.maxCount,
              (try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)) != nil else {
            drop(key)
            completionHandler(nil)
            return
        }
        // eigener Name in der Ablage: was das Portal vorschlägt, wird nie zu einem Pfad
        let file = folder.appendingPathComponent(UUID().uuidString)
        running[key]?.name = suggestedFilename
        running[key]?.file = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        let key = ObjectIdentifier(download)
        guard let entry = running[key], let file = entry.file else { drop(key); return }
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let before = files.reduce(0) { $0 + $1.data.count }
        guard size > 0, size <= ScoutViewController.maxFile, before + size <= ScoutViewController.maxAll, let data = try? Data(contentsOf: file) else {
            drop(key)
            return
        }
        try? FileManager.default.removeItem(at: file)
        running[key] = nil
        files.append(ScoutFile(name: entry.name.isEmpty ? "Datei" : entry.name, data: data))
        tell()
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        drop(ObjectIdentifier(download))
    }

    private func drop(_ key: ObjectIdentifier) {
        guard let entry = running.removeValue(forKey: key) else { return }
        if let file = entry.file { try? FileManager.default.removeItem(at: file) }
        lastFailed = true
        tell()
    }

    /// Leiste oben: was mit der Datei ist. Der Titel bleibt, solange noch nichts geschehen ist.
    private func tell() {
        guard let texts = texts else { return }
        let text = !running.isEmpty ? texts.busy : lastFailed ? texts.fail
            : files.isEmpty ? barTitle : texts.got.replacingOccurrences(of: "{n}", with: String(files.count))
        if label.text == text { return }
        label.text = text
        UIAccessibility.post(notification: .announcement, argument: text)
    }

    private func closeWhenLoaded(until: Date) {
        if running.isEmpty || Date() >= until { close(); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.closeWhenLoaded(until: until) }
    }

    // MARK: Fertig

    /// Fertig: die Seite ihren Stand festhalten lassen oder eine laufende Datei abwarten, dann schließen
    @objc func finish() {
        if finishing { return }
        finishing = true
        if texts != nil { closeWhenLoaded(until: Date().addingTimeInterval(ScoutViewController.waitForFiles)); return }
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
        openQuestion?(false)
        openQuestion = nil
        if let web = web {
            web.stopLoading()
            web.navigationDelegate = nil
            web.uiDelegate = nil
            if texts == nil { web.configuration.userContentController.removeScriptMessageHandler(forName: ScoutViewController.handlerName) }
            web.configuration.userContentController.removeAllUserScripts()
        }
        for entry in running.values { entry.download.cancel { _ in } }
        running = [:]
        try? FileManager.default.removeItem(at: folder)
        let result = ScoutResult(records: records, nav: nav, files: files)
        records = []
        nav = []
        files = []
        // auch dann ganz zu, wenn gerade eine Rückfrage darüber liegt
        (presentingViewController ?? self).dismiss(animated: true) { [completion] in
            completion(result)
        }
        web = nil
    }
}
