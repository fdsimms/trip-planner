import ImageIO
import UIKit
import UniformTypeIdentifiers

/// What the other app handed over: pictures and PDFs, and words or a link.
struct Shared {
  struct File {
    let name: String
    let type: String
    let bytes: Data
  }
  var files: [File] = []
  var text = ""
  /// A small one of the first picture, for the card.
  var picture: UIImage?

  /// Its one link, when that's all there is.
  var link: URL? {
    guard files.isEmpty, !text.contains(where: \.isWhitespace), let url = URL(string: text), url.scheme?.hasPrefix("http") == true else { return nil }
    return url
  }
  var name: String {
    if let paper = files.first(where: { $0.type == "application/pdf" }) { return files.count == 1 ? paper.name : "\(files.count) files" }
    if !files.isEmpty { return files.count == 1 ? "A picture" : "\(files.count) pictures" }
    return link?.host ?? String(text.prefix(80))
  }
  /// What kind of thing it is, when its name doesn't say.
  var kind: String? {
    if let link { return link.absoluteString == name ? nil : "Link" }
    return files.count == 1 && files[0].type == "application/pdf" ? "PDF" : files.isEmpty ? "Text" : nil
  }

  /// Anything it can't send stops all of it and says why, so nobody thinks that it went.
  static func read(_ providers: [NSItemProvider], most: ShareServer.Most) async throws -> Shared {
    var all = Shared(), words: [String] = []
    for provider in providers {
      if let file = try await file(from: provider, most: most) {
        guard all.files.count < most.files else { throw Trouble(why: "Share up to \(most.files) at a time.") }
        all.files.append(file)
        if all.picture == nil, file.type == "image/jpeg" { all.picture = UIImage(data: file.bytes)?.preparingThumbnail(of: CGSize(width: 160, height: 160)) }
      } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier), let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL {
        words.append(url.absoluteString)
      } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier), let said = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String {
        words.append(said.trimmingCharacters(in: .whitespacesAndNewlines))
      }
    }
    // Some apps give a link by itself and again inside the words.
    all.text = words.enumerated().filter { at, word in
      !word.isEmpty && !words.enumerated().contains { $0.offset != at && $0.element.contains(word) && ($0.element != word || $0.offset < at) }
    }.map { $0.element }.joined(separator: "\n")
    guard !all.files.isEmpty || !all.text.isEmpty else { throw Trouble(why: "There was nothing in that to send. Try a screenshot or a PDF.") }
    return all
  }

  private static func file(from provider: NSItemProvider, most: ShareServer.Most) async throws -> File? {
    let type = [UTType.pdf, .image, .fileURL].first { provider.hasItemConformingToTypeIdentifier($0.identifier) }
    guard let type else { return nil }
    guard let item = try? await provider.loadItem(forTypeIdentifier: type.identifier) else { throw Trouble(why: "The app it's in didn't hand it over. Try a screenshot instead.") }
    let url = item as? URL
    let name = url?.lastPathComponent ?? provider.suggestedName ?? "File"
    let isPicture = type == .image || (type == .fileURL && url.flatMap { UTType(filenameExtension: $0.pathExtension) }?.conforms(to: .image) == true)
    if isPicture {
      guard let small = jpeg(item) else { throw Trouble(why: "\(name) couldn't be opened. Try a screenshot of it instead.") }
      return File(name: (name as NSString).deletingPathExtension + ".jpg", type: "image/jpeg", bytes: small)
    }
    if type == .fileURL, url?.pathExtension.lowercased() != "pdf" { throw Trouble(why: "\(name) can't be sent. It has to be a picture or a PDF.") }
    // Its size is looked at first, because a card like this is stopped by iOS when it holds too much at once.
    let size = url.flatMap { try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize } ?? (item as? Data)?.count ?? 0
    guard size <= most.bytes else { throw Trouble(why: "\(name) is too big. The most is \(most.size).") }
    guard let bytes = (item as? Data) ?? url.flatMap({ try? Data(contentsOf: $0) }) else { throw Trouble(why: "\(name) couldn't be opened. Try a screenshot of it instead.") }
    return File(name: name.lowercased().hasSuffix(".pdf") ? name : name + ".pdf", type: "application/pdf", bytes: bytes)
  }

  /// Small enough to send, still easy to read, and without the place and time that a photo has inside it. It's made small while it's read, so a big one is never held whole.
  private static func jpeg(_ item: NSSecureCoding) -> Data? {
    let source: CGImageSource?
    switch item {
    case let url as URL: source = CGImageSourceCreateWithURL(url as CFURL, nil)
    case let data as Data: source = CGImageSourceCreateWithData(data as CFData, nil)
    case let image as UIImage: source = image.jpegData(compressionQuality: 0.9).flatMap { CGImageSourceCreateWithData($0 as CFData, nil) }
    default: source = nil
    }
    let how: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2200]
    guard let source, let small = CGImageSourceCreateThumbnailAtIndex(source, 0, how as CFDictionary) else { return nil }
    return UIImage(cgImage: small).jpegData(compressionQuality: 0.8)
  }
}
