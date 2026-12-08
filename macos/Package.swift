// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "LeaffishPool",
    platforms: [
        .macOS(.v15)
    ],
    products: [
        .executable(name: "LeaffishPool", targets: ["LeaffishPool"])
    ],
    targets: [
        .executableTarget(
            name: "LeaffishPool",
            path: "Sources/LeaffishPool",
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("WebKit"),
                .linkedFramework("CoreGraphics")
            ]
        )
    ]
)
