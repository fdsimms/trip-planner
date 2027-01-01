import Foundation

/// One thing being shared, from when the card comes up until it's sent.
@MainActor
final class Share: ObservableObject {
  enum Step {
    case starting
    /// Something to say, with nothing left to do here.
    case stopped(title: String, why: String)
    /// Ready to send, being sent, or not sent because of `trouble`.
    case ready(trouble: String?)
    case sending
    case sent
  }

  @Published private(set) var step = Step.starting
  @Published var tripId = ""
  private(set) var trips: [ShareServer.Trip] = []
  private(set) var what = Shared()
  let close: () -> Void

  private let providers: [NSItemProvider]
  private var server: ShareServer?
  /// The same one for every try, so the server knows when it has it already.
  private let id = UUID().uuidString

  init(from providers: [NSItemProvider], close: @escaping () -> Void) {
    self.providers = providers
    self.close = close
  }

  var trip: ShareServer.Trip? { trips.first { $0.id == tripId } }

  func start() async {
    step = .starting
    guard let held = ShareKey.read() else {
      step = .stopped(title: "Open a trip first", why: "Open Wanderment and go to your trip. Then come back and share this again.")
      return
    }
    let server = ShareServer(held: held)
    self.server = server
    do {
      let answer = try await server.trips()
      trips = answer.trips
      // The server puts the next one coming up first.
      tripId = trips.first?.id ?? ""
      what = try await Shared.read(providers, most: answer.most)
      step = .ready(trouble: nil)
    } catch let trouble as Trouble {
      step = .stopped(title: trouble.title, why: trouble.why)
    } catch {
      step = .stopped(title: "Couldn't send this", why: "Something went wrong. Try again in a minute.")
    }
  }

  func send() async {
    guard let server else { return }
    step = .sending
    do {
      try await server.send(what, to: tripId, id: id)
      step = .sent
    } catch {
      step = .ready(trouble: (error as? Trouble)?.why ?? "Something went wrong. Try again in a minute.")
    }
  }
}

/// Something to say to whoever is sharing.
struct Trouble: Error {
  var title = "Couldn't send this"
  let why: String
}
