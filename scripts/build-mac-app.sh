#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${1:-1.2.5}"
APP_NAME="LeaffishPool"
BUILD_DIR="$ROOT_DIR/build"
APP_BUNDLE="$BUILD_DIR/$APP_NAME.app"
CONTENTS_DIR="$APP_BUNDLE/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
WEB_DEST="$RESOURCES_DIR/web"

echo "[1/5] Building production web bundle..."
cd "$ROOT_DIR"
bun run build

echo "[2/5] Compiling Swift 6 release binary..."
cd "$ROOT_DIR/macos"
swift build -c release
BIN_PATH="$(swift build -c release --show-bin-path)/$APP_NAME"
if [[ ! -x "$BIN_PATH" ]]; then
  echo "ERROR: Compiled binary not found at $BIN_PATH" >&2
  exit 1
fi

echo "[3/5] Generating macOS AppIcon.icns..."
ICON_TMP="$(mktemp -d)"
trap 'rm -rf "$ICON_TMP"' EXIT
ICON_PNG="$ICON_TMP/icon_1024.png"
ICONSET_DIR="$ICON_TMP/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"

swift -e '
import AppKit
let size = NSSize(width: 1024, height: 1024)
let img = NSImage(size: size)
img.lockFocus()
let ctx = NSGraphicsContext.current!.cgContext

// Rounded walnut + emerald felt background
let bgRect = CGRect(x: 40, y: 40, width: 944, height: 944)
let bgPath = CGPath(roundedRect: bgRect, cornerWidth: 210, cornerHeight: 210, transform: nil)
ctx.addPath(bgPath)
ctx.clip()

let colors = [
    NSColor(calibratedRed: 0.10, green: 0.37, blue: 0.23, alpha: 1.0).cgColor,
    NSColor(calibratedRed: 0.05, green: 0.20, blue: 0.12, alpha: 1.0).cgColor
] as CFArray
let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0.0, 1.0])!
ctx.drawRadialGradient(grad, startCenter: CGPoint(x: 512, y: 620), startRadius: 60, endCenter: CGPoint(x: 512, y: 512), endRadius: 640, options: [.drawsAfterEndLocation])

// Brass border ring
ctx.resetClip()
ctx.addPath(bgPath)
ctx.setStrokeColor(NSColor(calibratedRed: 0.82, green: 0.65, blue: 0.32, alpha: 1.0).cgColor)
ctx.setLineWidth(28)
ctx.strokePath()

// Glossy 8-ball sphere
let ballRect = CGRect(x: 202, y: 202, width: 620, height: 620)
ctx.saveGState()
ctx.addEllipse(in: ballRect)
ctx.clip()
let bColors = [
    NSColor(calibratedRed: 0.28, green: 0.28, blue: 0.30, alpha: 1.0).cgColor,
    NSColor(calibratedRed: 0.06, green: 0.06, blue: 0.08, alpha: 1.0).cgColor
] as CFArray
let bGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: bColors, locations: [0.0, 1.0])!
ctx.drawRadialGradient(bGrad, startCenter: CGPoint(x: 410, y: 650), startRadius: 20, endCenter: CGPoint(x: 512, y: 512), endRadius: 340, options: [.drawsAfterEndLocation])
ctx.restoreGState()

// White number disc
let discRect = CGRect(x: 372, y: 372, width: 280, height: 280)
ctx.setFillColor(NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.90, alpha: 1.0).cgColor)
ctx.fillEllipse(in: discRect)

// Bold "8"
let attrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 196, weight: .heavy),
    .foregroundColor: NSColor(calibratedRed: 0.08, green: 0.08, blue: 0.10, alpha: 1.0)
]
let str = NSAttributedString(string: "8", attributes: attrs)
let strSize = str.size()
str.draw(at: NSPoint(x: 512 - strSize.width / 2, y: 512 - strSize.height / 2 - 6))

// Specular highlight
ctx.setFillColor(NSColor(calibratedWhite: 1.0, alpha: 0.24).cgColor)
ctx.fillEllipse(in: CGRect(x: 300, y: 635, width: 210, height: 115))

img.unlockFocus()
if let tiff = img.tiffRepresentation,
   let rep = NSBitmapImageRep(data: tiff),
   let png = rep.representation(using: .png, properties: [:]) {
    try png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
}
' "$ICON_PNG"

for sz in 16 32 128 256 512; do
  sips -z $sz $sz "$ICON_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z $sz2 $sz2 "$ICON_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET_DIR" -o "$ICON_TMP/AppIcon.icns"

echo "[4/5] Assembling $APP_BUNDLE..."
rm -rf "$APP_BUNDLE"
mkdir -p "$MACOS_DIR" "$WEB_DEST"
cp "$BIN_PATH" "$MACOS_DIR/$APP_NAME"
cp -R "$ROOT_DIR/dist/." "$WEB_DEST/"
cp "$ICON_TMP/AppIcon.icns" "$RESOURCES_DIR/AppIcon.icns"

cat > "$CONTENTS_DIR/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key>
    <string>${APP_NAME}</string>
    <key>CFBundleDisplayName</key>
    <string>${APP_NAME}</string>
    <key>CFBundleIdentifier</key>
    <string>com.leaffish.pool</string>
    <key>CFBundleVersion</key>
    <string>6</string>
    <key>CFBundleShortVersionString</key>
    <string>${VERSION}</string>
    <key>CFBundleExecutable</key>
    <string>${APP_NAME}</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>LSMinimumSystemVersion</key>
    <string>15.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSSupportsAutomaticGraphicsSwitching</key>
    <false/>
</dict>
</plist>
EOF

echo "[5/5] Ad-hoc signing $APP_BUNDLE..."
codesign --force --deep --sign - "$APP_BUNDLE"
codesign --verify --deep --strict "$APP_BUNDLE"

echo "Built and signed: $APP_BUNDLE"
