import Foundation

/// The two things the card asks the server (server/src/sharing.ts).
struct ShareServer {
  let held: ShareKey

  struct Trip: Decodable, Identifiable {
    let id: String
    let title: String
    /// Its dates, in words.
    let when: String
  }
  /// What the server takes at once: how many files, how big each can be, and that in words.
  struct Most: Decodable {
    let files: Int
    let bytes: Int
    let size: String
  }
  struct Trips: Decodable {
    let trips: [Trip]
    let most: Most
  }
  private struct Refused: Decodable { let error: String }

  /// Which trips are still to come depends on the day it is where the phone is.
  func trips() async throws -> Trips {
    let now = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date())
    let today = String(format: "%04d-%02d-%02d", now.year ?? 0, now.month ?? 0, now.day ?? 0)
    let data = try await ask(URLRequest(url: address("shared/trips", today: today)))
    guard let answer = try? JSONDecoder().decode(Trips.self, from: data) else { throw Trouble(why: "Something went wrong. Try again in a minute.") }
    return answer
  }

  func send(_ what: Shared, to trip: String, id: String) async throws {
    let edge = "wanderment-\(UUID().uuidString)"
    var form = Data()
    func add(_ head: String, _ bytes: Data) {
      form.append(Data("--\(edge)\r\nContent-Disposition: form-data; \(head)\r\n\r\n".utf8))
      form.append(bytes)
      form.append(Data("\r\n".utf8))
    }
    add("name=\"id\"", Data(id.utf8))
    if !what.text.isEmpty { add("name=\"text\"", Data(what.text.utf8)) }
    for file in what.files {
      // A quote or a new line in its name would end the line it's on.
      let name = file.name.components(separatedBy: CharacterSet(charactersIn: "\"\\").union(.newlines)).joined(separator: " ")
      add("name=\"file\"; filename=\"\(name)\"\r\nContent-Type: \(file.type)", file.bytes)
    }
    form.append(Data("--\(edge)--\r\n".utf8))
    var request = URLRequest(url: address("shared/trips/\(trip)"))
    request.httpMethod = "POST"
    request.setValue("multipart/form-data; boundary=\(edge)", forHTTPHeaderField: "Content-Type")
    request.httpBody = form
    request.timeoutInterval = 60
    _ = try await ask(request)
  }

  private func address(_ path: String, today: String? = nil) -> URL {
    let url = held.site.appendingPathComponent("api").appendingPathComponent(path)
    return today.map { url.appending(queryItems: [URLQueryItem(name: "today", value: $0)]) } ?? url
  }

  private func ask(_ request: URLRequest) async throws -> Data {
    var request = request
    request.setValue("Bearer \(held.key)", forHTTPHeaderField: "Authorization")
    guard let (data, response) = try? await URLSession.shared.data(for: request) else {
      throw Trouble(why: "Check your internet connection, then try again.")
    }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    guard status != 200 else { return data }
    let why = (try? JSONDecoder().decode(Refused.self, from: data))?.error ?? "Something went wrong. Try again in a minute."
    throw Trouble(title: status == 401 ? "Open a trip first" : "Couldn't send this", why: why)
  }
}
