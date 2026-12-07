import AppKit
import WebKit

final class WindowDragStrip: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 { window?.performZoom(nil) }
        else { window?.performDrag(with: event) }
    }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let runtime = Process()
    let input = Pipe()
    let output = Pipe()
    let origin = URL(string: "http://127.0.0.1:4786")!
    var window: NSWindow!
    var web: WKWebView!
    var quitting = false
    private var choosingFiles = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let sessionKey = UUID().uuidString
        let config = WKWebViewConfiguration()
        config.userContentController.addUserScript(WKUserScript(source: "if(location.origin === 'http://127.0.0.1:4786') window.thinkshaperDesktopKey = '\(sessionKey)'", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "ThinkShaper"
        window.minSize = NSSize(width: 640, height: 420)
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        let content = NSView()
        window.contentView = content
        web.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(web)
        let dragStrip = WindowDragStrip()
        dragStrip.translatesAutoresizingMaskIntoConstraints = false
        dragStrip.setAccessibilityElement(false)
        content.addSubview(dragStrip)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: content.topAnchor),
            web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            dragStrip.topAnchor.constraint(equalTo: content.topAnchor),
            dragStrip.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 84),
            dragStrip.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            dragStrip.heightAnchor.constraint(equalToConstant: 30)
        ])
        window.center()
        window.setFrameAutosaveName("ThinkShaper Canvas")
        window.makeKeyAndOrderFront(nil)
        installMenus()
        NSApp.activate(ignoringOtherApps: true)

        let resources = Bundle.main.resourceURL!
        runtime.executableURL = resources.appendingPathComponent("node")
        runtime.arguments = [resources.appendingPathComponent("mac/server.mjs").path]
        runtime.currentDirectoryURL = resources
        var environment = ProcessInfo.processInfo.environment
        environment["THINKSHAPER_DESKTOP_SESSION"] = sessionKey
        environment["THINKSHAPER_DESKTOP_PORT"] = "4786"
        runtime.environment = environment
        runtime.standardOutput = output
        runtime.standardInput = input
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty else {handle.readabilityHandler = nil; return}
            if String(decoding: data, as: UTF8.self).contains("READY") {
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.web.load(URLRequest(url: self.origin))
                }
            }
        }
        runtime.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, !self.quitting else {return}
                self.fail("本机服务已退出。请检查 4786 端口是否已被其他程序占用，然后重新打开 ThinkShaper。")
            }
        }
        do { try runtime.run() } catch { fail("无法启动随客户端打包的本机服务。") }
    }
    func fail(_ text: String) {
        let alert = NSAlert()
        alert.messageText = "无法打开画布"
        alert.informativeText = text
        alert.runModal()
        NSApp.terminate(nil)
    }
    func installMenus() {
        let bar = NSMenu()
        let appItem = bar.addItem(withTitle: "ThinkShaper", action: nil, keyEquivalent: "")
        let appMenu = NSMenu()
        appItem.submenu = appMenu
        appMenu.addItem(withTitle: "退出 ThinkShaper", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let editItem = bar.addItem(withTitle: "编辑", action: nil, keyEquivalent: "")
        let edit = NSMenu(title: "编辑")
        editItem.submenu = edit
        for (label, action, key) in [("撤销","undo:","z"),("剪切","cut:","x"),("拷贝","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle: label, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        NSApp.mainMenu = bar
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload { decisionHandler(.download); return }
        if url.scheme == origin.scheme && url.host == origin.host && url.port == origin.port { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated && ["https","http"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.url : nil) }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard !choosingFiles, !quitting else { completionHandler(nil); return }
        choosingFiles = true
        // Leave WebKit's pointer-up callback before AppKit starts its modal loop.
        // Keep ownership of the WebKit reply through both OK and Cancel.
        DispatchQueue.main.async {
            defer { self.choosingFiles = false }
            guard !self.quitting, self.window.isVisible else { completionHandler(nil); return }
            let panel = NSOpenPanel()
            panel.allowsMultipleSelection = parameters.allowsMultipleSelection
            panel.canChooseDirectories = parameters.allowsDirectories
            let result = panel.runModal()
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        quitting = true
        input.fileHandleForWriting.closeFile()
        if runtime.isRunning { runtime.terminate() }
    }
}

let delegate = App()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
