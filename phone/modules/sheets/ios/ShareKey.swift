import Foundation
import Security

/// What the share card sends things in with (server/src/sharing.ts), and where to. The app keeps it here when the site gives it one, and the card is a program of
/// its own that reads it. So this file is in both (plugins/withShareExtension.js). It can list trips and send something in, and nothing else.
struct ShareKey: Codable {
  let key: String
  let site: URL

  /// What the two of them share. Also in app.json, for the app, and in plugins/withShareExtension.js.
  private static let group = "group.com.fdsimms.wanderment"
  private static let place: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "wanderment.share",
    kSecAttrAccount as String: "key",
    kSecAttrAccessGroup as String: group,
  ]

  static func read() -> ShareKey? {
    var query = place
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
    return try? JSONDecoder().decode(ShareKey.self, from: data)
  }

  static func forget() {
    SecItemDelete(place as CFDictionary)
  }

  /// False when iOS wouldn't keep it.
  func keep() -> Bool {
    guard let data = try? JSONEncoder().encode(self) else { return false }
    Self.forget()
    var item = Self.place
    item[kSecValueData as String] = data
    // Never in a backup, or on another phone.
    item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
  }
}
