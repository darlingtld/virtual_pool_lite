import AppKit
import WebKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var window: NSWindow?
    private var webView: PoolWebView?
    private var schemeHandler: BundleAssetSchemeHandler?

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMainMenu()

        let webRoot = resolveWebRootURL()
        let handler = BundleAssetSchemeHandler(webRootURL: webRoot)
        self.schemeHandler = handler

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(handler, forURLScheme: "vpmac")
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        let contentRect = NSRect(x: 0, y: 0, width: 1440, height: 900)
        let web = PoolWebView(frame: contentRect, configuration: config)
        web.autoresizingMask = [.width, .height]
        web.setValue(false, forKey: "drawsBackground")
        config.userContentController.add(web, name: "vpHost")
        self.webView = web

        let win = NSWindow(
            contentRect: contentRect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        win.title = "LeaffishPool"
        win.titleVisibility = .hidden
        win.titlebarAppearsTransparent = true
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(calibratedRed: 0.07, green: 0.05, blue: 0.03, alpha: 1.0)
        win.minSize = NSSize(width: 1024, height: 640)
        win.collectionBehavior = [.fullScreenPrimary]
        win.acceptsMouseMovedEvents = true
        win.delegate = self
        win.contentView = web
        win.center()
        win.makeKeyAndOrderFront(nil)
        win.makeFirstResponder(web)
        self.window = win

        NSApp.activate(ignoringOtherApps: true)

        if let indexURL = URL(string: "vpmac://app/index.html") {
            web.load(URLRequest(url: indexURL))
        }
    }

    private func resolveWebRootURL() -> URL {
        // 1. Standard packaged .app/Contents/Resources/web
        if let resURL = Bundle.main.resourceURL {
            let bundledWeb = resURL.appendingPathComponent("web", isDirectory: true)
            if FileManager.default.fileExists(atPath: bundledWeb.appendingPathComponent("index.html").path) {
                return bundledWeb
            }
        }
        // 2. Fallback to repo dist/ when launched directly via `swift run`
        let cwdDist = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            .appendingPathComponent("dist", isDirectory: true)
        return cwdDist
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        // App menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(
            withTitle: "Quit LeaffishPool",
            action: #selector(NSApplication.terminate(_:)),
            keyEquivalent: "q"
        )
        appMenuItem.submenu = appMenu

        // View menu (Fullscreen Cmd+F & Ctrl+Cmd+F)
        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "View")
        let fsItem = NSMenuItem(
            title: "Toggle Full Screen",
            action: #selector(NSWindow.toggleFullScreen(_:)),
            keyEquivalent: "f"
        )
        fsItem.keyEquivalentModifierMask = [.command]
        viewMenu.addItem(fsItem)
        viewMenuItem.submenu = viewMenu

        NSApp.mainMenu = mainMenu
    }

    func windowDidResignKey(_ notification: Notification) {
        webView?.unlockPointer(notifyWeb: true)
    }

    func windowWillClose(_ notification: Notification) {
        webView?.unlockPointer(notifyWeb: false)
    }

    func applicationWillResignActive(_ notification: Notification) {
        webView?.unlockPointer(notifyWeb: true)
    }

    func applicationWillTerminate(_ notification: Notification) {
        webView?.unlockPointer(notifyWeb: false)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
