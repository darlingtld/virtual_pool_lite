import AppKit
import CoreGraphics
import WebKit

@MainActor
final class PoolWebView: WKWebView, WKScriptMessageHandler {
    private(set) var isPointerLocked = false
    private var cursorHidden = false
    private var trackingArea: NSTrackingArea?
    private var useWarpFallback = false

    override var acceptsFirstResponder: Bool { true }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let existing = trackingArea {
            removeTrackingArea(existing)
        }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.activeInKeyWindow, .mouseMoved, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        trackingArea = area
    }

    // Suppress WebKit right-click context menu so right-drag freely orbits table
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        menu.removeAllItems()
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == "vpHost",
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            return
        }

        if type == "lockPointer" {
            lockPointer()
        } else if type == "unlockPointer" {
            unlockPointer(notifyWeb: false)
        }
    }

    func lockPointer() {
        guard !isPointerLocked else { return }
        guard let win = window, win.isKeyWindow else { return }

        isPointerLocked = true
        let err = CGAssociateMouseAndMouseCursorPosition(boolean_t(0))
        useWarpFallback = (err != .success)
        if !cursorHidden {
            NSCursor.hide()
            cursorHidden = true
        }
        warpCursorToWindowCenter()
    }

    func unlockPointer(notifyWeb: Bool) {
        guard isPointerLocked || cursorHidden else { return }
        isPointerLocked = false
        useWarpFallback = false
        _ = CGAssociateMouseAndMouseCursorPosition(boolean_t(1))
        if cursorHidden {
            NSCursor.unhide()
            cursorHidden = false
        }
        if notifyWeb {
            evaluateJavaScript("window.__vpNativePointerUnlocked && window.__vpNativePointerUnlocked();", completionHandler: nil)
        }
    }

    private func warpCursorToWindowCenter() {
        guard let win = window, let screen = win.screen ?? NSScreen.main else { return }
        let frame = win.frame
        let centerX = frame.midX
        // CGDisplay coordinate space has origin at top-left of primary screen
        let primaryHeight = NSScreen.screens.first?.frame.height ?? screen.frame.height
        let centerY = primaryHeight - frame.midY
        CGWarpMouseCursorPosition(CGPoint(x: centerX, y: centerY))
    }

    private func forwardMouseDelta(from event: NSEvent) {
        guard isPointerLocked else { return }
        let dx = Double(event.deltaX)
        let dy = Double(event.deltaY)
        if dx == 0 && dy == 0 { return }

        let buttons = Int(NSEvent.pressedMouseButtons)
        let js = String(format: "window.__vpNativeMouseDelta && window.__vpNativeMouseDelta(%.4f, %.4f, %d);", dx, dy, buttons)
        evaluateJavaScript(js, completionHandler: nil)

        if useWarpFallback {
            warpCursorToWindowCenter()
        }
    }

    override func mouseMoved(with event: NSEvent) {
        if isPointerLocked {
            forwardMouseDelta(from: event)
        } else {
            super.mouseMoved(with: event)
        }
    }

    override func mouseDragged(with event: NSEvent) {
        if isPointerLocked {
            forwardMouseDelta(from: event)
        } else {
            super.mouseDragged(with: event)
        }
    }

    override func rightMouseDragged(with event: NSEvent) {
        if isPointerLocked {
            forwardMouseDelta(from: event)
        } else {
            super.rightMouseDragged(with: event)
        }
    }

    override func scrollWheel(with event: NSEvent) {
        // Smoothly forward mouse wheel & two-finger trackpad scroll for camera zoom (even when pointer-locked)
        let raw = Double(event.hasPreciseScrollingDeltas ? event.scrollingDeltaY : event.scrollingDeltaY * 14.0)
        if abs(raw) > 0.01 {
            // Scroll up (positive raw in AppKit) zooms IN (negative delta); scroll down zooms OUT
            let zoomDelta = max(-2.2, min(2.2, -raw * 0.014))
            let js = String(format: "window.__vpNativeZoomDelta && window.__vpNativeZoomDelta(%.4f);", zoomDelta)
            evaluateJavaScript(js, completionHandler: nil)
        }
    }

    override func magnify(with event: NSEvent) {
        // Trackpad pinch-to-zoom: positive magnification zooms IN (negative delta)
        let mag = Double(event.magnification)
        if abs(mag) > 0.0005 {
            let zoomDelta = max(-2.2, min(2.2, -mag * 5.5))
            let js = String(format: "window.__vpNativeZoomDelta && window.__vpNativeZoomDelta(%.4f);", zoomDelta)
            evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // Suppress AppKit's default NSBeep() when non-editable WebView receives held game keys (Space, E, B, S, etc.)
    override func doCommand(by selector: Selector) {}
    override func noResponder(for eventSelector: Selector) {}

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 && isPointerLocked { // Esc
            unlockPointer(notifyWeb: true)
        }
        super.keyDown(with: event)
    }
}
