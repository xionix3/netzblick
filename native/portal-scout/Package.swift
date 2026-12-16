// swift-tools-version: 5.9
import PackageDescription

// Netzblick: Portal erkunden unter iOS (JS-Name „PortalScout“, wie PortalScoutPlugin.java unter Android)
let package = Package(
    name: "NetzblickPortalScout",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "NetzblickPortalScout",
            targets: ["PortalScoutPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "PortalScoutPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/PortalScoutPlugin")
    ]
)
