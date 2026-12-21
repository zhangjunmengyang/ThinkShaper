import AppKit
import UniformTypeIdentifiers

struct OpenFailure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func openProjectPanel(_ file: URL) throws -> URL {
    let fm = FileManager.default
    let home = fm.homeDirectoryForCurrentUser.path
    let versions = home + "/.nvm/versions/node"
    let nvm = ((try? fm.contentsOfDirectory(atPath: versions)) ?? [])
        .sorted { $0.compare($1, options: .numeric) == .orderedDescending }
        .map { versions + "/" + $0 + "/bin/node" }
    let paths = ["/opt/homebrew/bin/node", "/usr/local/bin/node", home + "/.volta/bin/node",
                 home + "/.local/bin/node"] + nvm
    guard let node = paths.first(where: fm.isExecutableFile(atPath:)) else {
        throw OpenFailure("需要安装 Node.js 22 或更新版本。")
    }
    guard let script = Bundle.main.url(forResource: "thinkshaper", withExtension: "mjs", subdirectory: "scripts"),
          fm.fileExists(atPath: file.path), file.pathExtension == "thinkshaper" else {
        throw OpenFailure("找不到画布文件。")
    }
    let process = Process(), output = Pipe()
    process.executableURL = URL(fileURLWithPath: node)
    process.arguments = [script.path, "open", "--host", "finder", "--file", file.path, "--session", "finder"]
    process.standardOutput = output
    process.standardError = output
    try process.run()
    let data = output.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    guard process.terminationStatus == 0, let value = reply?["url"] as? String,
          let url = URL(string: value), url.scheme == "http", url.host == "127.0.0.1" else {
        throw OpenFailure(reply?["error"] as? String ?? "请检查画布格式和 Node.js 版本。")
    }
    return url
}

final class Launcher: NSObject, NSApplicationDelegate {
    var receivedFile = false
    func application(_ application: NSApplication, open urls: [URL]) {
        receivedFile = true
        for file in urls {
            do {
                guard NSWorkspace.shared.open(try openProjectPanel(file)) else { throw OpenFailure("浏览器未打开。") }
            } catch {
                application.activate(ignoringOtherApps: true)
                NSAlert(error: error).runModal()
            }
        }
        application.terminate(nil)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if receivedFile { return }
        let dialog = NSOpenPanel()
        dialog.allowedContentTypes = [UTType(filenameExtension: "thinkshaper") ?? .json]
        NSApp.activate(ignoringOtherApps: true)
        if dialog.runModal() == .OK { application(NSApp, open: dialog.urls) }
        else { NSApp.terminate(nil) }
    }
}

if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--check" {
    let url = try openProjectPanel(URL(fileURLWithPath: CommandLine.arguments[2]))
    print("Local canvas ready on \(url.host ?? "")")
} else {
    let app = NSApplication.shared
    let launcher = Launcher()
    app.delegate = launcher
    app.run()
}
