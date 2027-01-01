const path = require("path");
const { withXcodeProject } = require("expo/config-plugins");
const { addAppExtensionTarget } = require("./lib/nativeTarget");

// Puts the share card (targets/share) into the Xcode project, which is made again for every build. Its name, the group and the identifier are in app.json too: the app
// reads the group there, and eas makes the card's own signing profile from what's under extra.eas.
const NAME = "WandermentShare", GROUP = "group.com.fdsimms.wanderment";
const CARD = path.join(__dirname, "..", "targets", "share"), SHEETS = path.join(__dirname, "..", "modules", "sheets", "ios");

const plist = (inside) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${inside}
</dict>
</plist>
`;

// It's offered for pictures, files, a web page and words. iOS can't be told "only PDFs" here without hiding it from some apps that have them, so the card says what it can't send.
// The class is looked up by name when somebody taps it: a wrong one isn't an error anywhere, and nothing happens.
const info = plist(`	<key>CFBundleDevelopmentRegion</key>
	<string>$(DEVELOPMENT_LANGUAGE)</string>
	<key>CFBundleDisplayName</key>
	<string>Wanderment</string>
	<key>CFBundleExecutable</key>
	<string>$(EXECUTABLE_NAME)</string>
	<key>CFBundleIdentifier</key>
	<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>$(PRODUCT_NAME)</string>
	<key>CFBundlePackageType</key>
	<string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
	<key>CFBundleShortVersionString</key>
	<string>$(MARKETING_VERSION)</string>
	<key>CFBundleVersion</key>
	<string>$(CURRENT_PROJECT_VERSION)</string>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.share-services</string>
		<key>NSExtensionPrincipalClass</key>
		<string>$(PRODUCT_MODULE_NAME).ShareViewController</string>
		<key>NSExtensionAttributes</key>
		<dict>
			<key>NSExtensionActivationRule</key>
			<dict>
				<key>NSExtensionActivationSupportsImageWithMaxCount</key>
				<integer>3</integer>
				<key>NSExtensionActivationSupportsFileWithMaxCount</key>
				<integer>3</integer>
				<key>NSExtensionActivationSupportsWebURLWithMaxCount</key>
				<integer>1</integer>
				<key>NSExtensionActivationSupportsText</key>
				<true/>
			</dict>
		</dict>
	</dict>`);

const entitlements = plist(`	<key>com.apple.security.application-groups</key>
	<array>
		<string>${GROUP}</string>
	</array>`);

module.exports = (config) =>
  withXcodeProject(config, (mod) => {
    addAppExtensionTarget({
      project: mod.modResults,
      platformProjectRoot: mod.modRequest.platformProjectRoot,
      targetName: NAME,
      bundleIdentifier: `${config.ios.bundleIdentifier}.${NAME}`,
      // The app's own. With a higher one the card would be missing on an older phone, and nothing would say why.
      deploymentTarget: "16.4",
      sourceFiles: [...["ShareViewController", "Share", "ShareServer", "Shared", "ShareCard"].map((n) => ({ dir: CARD, name: `${n}.swift` })), { dir: SHEETS, name: "ShareKey.swift" }],
      infoPlist: info,
      entitlements,
      frameworks: ["UIKit.framework", "SwiftUI.framework", "Security.framework", "ImageIO.framework", "UniformTypeIdentifiers.framework"],
      extraBuildSettings: { PRODUCT_MODULE_NAME: NAME, MARKETING_VERSION: config.version },
    });
    return mod;
  });
