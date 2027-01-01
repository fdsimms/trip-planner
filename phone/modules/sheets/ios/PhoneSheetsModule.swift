import ContactsUI
import ExpoModulesCore
import QuickLook
import UIKit
import WebKit

/// What a page can't do by itself in an app. A link to a file would replace the page with no way back, and window.print() does nothing.
public class PhoneSheetsModule: Module {
  private let shown = ShownFile()
  private let form = NewContact()

  public func definition() -> ModuleDefinition {
    Name("PhoneSheets")

    AsyncFunction("show") { (name: String, data: String) in
      guard let bytes = Data(base64Encoded: data) else { throw CouldNot("The file didn't arrive whole.") }
      guard let screen = self.appContext?.utilities?.currentViewController() else { throw CouldNot("There's nothing on the screen to open it over.") }
      // Quick Look shows a contact too, but with nothing on it that saves it.
      if name.lowercased().hasSuffix(".vcf"), let contact = try CNContactVCardSerialization.contacts(with: bytes).first {
        let form = CNContactViewController(forNewContact: contact)
        form.delegate = self.form
        return screen.present(UINavigationController(rootViewController: form), animated: true)
      }
      self.shown.url = try Self.keep(bytes, name)
      let look = QLPreviewController()
      look.dataSource = self.shown
      screen.present(look, animated: true)
    }.runOnQueue(.main)

    // The card in the share sheet (targets/share) is a program of its own, which can't ask the page who this is.
    AsyncFunction("share") { (key: String, site: URL) in
      if key.isEmpty { return ShareKey.forget() }
      guard ShareKey(key: key, site: site).keep() else { throw CouldNot("iOS didn't keep it.") }
    }

    AsyncFunction("print") { (title: String, promise: Promise) in
      guard let window = self.appContext?.utilities?.currentViewController()?.view.window, let page = Self.page(in: window) else {
        return promise.reject(CouldNot("There's no page to print."))
      }
      let info = UIPrintInfo.printInfo()
      info.jobName = title
      let panel = UIPrintInteractionController.shared
      panel.printInfo = info
      panel.printFormatter = page.viewPrintFormatter()
      // Answered when it closes. Backing out isn't something that went wrong.
      let opened = panel.present(animated: true) { _, _, error in
        if let error { promise.reject(CouldNot(error.localizedDescription)) } else { promise.resolve() }
      }
      if !opened { promise.reject(CouldNot("iOS didn't open its print panel.")) }
    }.runOnQueue(.main)
  }

  /// Only the last one is kept, because it can be somebody's ticket.
  private static func keep(_ bytes: Data, _ name: String) throws -> URL {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("shown", isDirectory: true)
    try? FileManager.default.removeItem(at: folder)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let plain = name.components(separatedBy: CharacterSet(charactersIn: "/:")).joined(separator: "-")
    let url = folder.appendingPathComponent(plain.isEmpty ? "File" : plain)
    try bytes.write(to: url, options: .completeFileProtection)
    return url
  }

  private static func page(in view: UIView) -> WKWebView? {
    if let web = view as? WKWebView { return web }
    for inner in view.subviews { if let web = page(in: inner) { return web } }
    return nil
  }
}

private final class ShownFile: NSObject, QLPreviewControllerDataSource {
  var url: URL?
  func numberOfPreviewItems(in controller: QLPreviewController) -> Int { url == nil ? 0 : 1 }
  func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { url! as NSURL }
}

private final class NewContact: NSObject, CNContactViewControllerDelegate {
  /// Saved, or backed out of. iOS does the saving.
  func contactViewController(_ viewController: CNContactViewController, didCompleteWith contact: CNContact?) {
    viewController.dismiss(animated: true)
  }
}

private final class CouldNot: GenericException<String> {
  override var reason: String { param }
}
