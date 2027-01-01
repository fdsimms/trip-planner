import SwiftUI

/// The card, at the bottom of the screen over the app that something is shared from.
struct ShareCard: View {
  @ObservedObject var share: Share
  @State private var height: CGFloat = 0

  var body: some View {
    GeometryReader { screen in
      ZStack(alignment: .bottom) {
        Color.black.opacity(0.45).ignoresSafeArea().accessibilityHidden(true)
        // As tall as what's in it, until the screen has no more room. Then it scrolls.
        ScrollView {
          inside
            .padding(.horizontal, 16)
            .padding(.vertical, 20)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
            .background(GeometryReader { Color.clear.preference(key: Tall.self, value: $0.size.height) })
        }
        .onPreferenceChange(Tall.self) { height = $0 }
        .frame(height: min(max(height, 1), screen.size.height - 20))
        .clipped()
        .background(Paint.ground.clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous)).padding(.bottom, -60).ignoresSafeArea(edges: .bottom))
      }
    }
    .foregroundColor(Paint.ink)
    .task { await share.start() }
  }

  @ViewBuilder private var inside: some View {
    switch share.step {
    case .starting:
      VStack(alignment: .leading, spacing: 16) {
        top("Send to a trip")
        ProgressView().frame(maxWidth: .infinity, minHeight: 120).accessibilityLabel("Getting your trips")
      }
    case let .stopped(title, why):
      VStack(alignment: .leading, spacing: 16) {
        top(title)
        Text(why)
        Big("Done", plain: true, action: share.close)
      }
    case .sent:
      VStack(alignment: .leading, spacing: 16) {
        Image(systemName: "checkmark.circle.fill").font(.system(size: 52)).foregroundColor(Paint.sea).accessibilityHidden(true)
        Text("Sent to \(share.trip?.title ?? "the trip")").font(.title2.bold()).accessibilityAddTraits(.isHeader)
        Text("It waits there until a planner adds it.")
        Big("Done", plain: true, action: share.close)
      }
    case let .ready(trouble):
      form(trouble: trouble, sending: false)
    case .sending:
      form(trouble: nil, sending: true)
    }
  }

  private func form(trouble: String?, sending: Bool) -> some View {
    VStack(alignment: .leading, spacing: 16) {
      top("Send to a trip")
      thing
      if share.what.link != nil { note("Only the link is sent. Take a screenshot of the page and share that to fill in more.") }
      which.disabled(sending)
      VStack(spacing: 8) {
        fact("What happens next", "A planner checks it")
        fact("Who can see it", "You and the planners")
        // A link by itself isn't read (linkAlone, shared/sharing.ts).
        if share.what.link == nil { fact("Who reads it", "Claude, to fill in details") }
      }
      if let trouble { note("Couldn't send this.\n\(trouble)") }
      Big(sending ? "Sending" : trouble == nil ? "Send" : "Try again", busy: sending) { Task { await share.send() } }
    }
  }

  private func top(_ title: String) -> some View {
    HStack(spacing: 12) {
      Text(title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
      Spacer(minLength: 0)
      Button(action: share.close) {
        Image(systemName: "xmark").font(.body.bold()).frame(width: 44, height: 44).background(Paint.gray, in: Circle())
      }
      .accessibilityLabel("Close")
    }
  }

  private var thing: some View {
    HStack(spacing: 12) {
      if let picture = share.what.picture {
        Image(uiImage: picture).resizable().scaledToFill().frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 8)).accessibilityHidden(true)
      } else {
        Image(systemName: share.what.link != nil ? "link" : share.what.files.isEmpty ? "text.alignleft" : "doc.text").font(.title2).frame(width: 44).accessibilityHidden(true)
      }
      VStack(alignment: .leading, spacing: 2) {
        Text(share.what.name).bold().lineLimit(3)
        if let kind = share.what.kind { Text(kind).font(.subheadline).foregroundColor(Paint.soft) }
      }
      Spacer(minLength: 0)
    }
    .padding(12)
    .background(Paint.gray, in: RoundedRectangle(cornerRadius: 14))
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder private var which: some View {
    if share.trips.count == 1, let only = share.trips.first {
      fact("Trip", only.title)
    } else {
      VStack(alignment: .leading, spacing: 6) {
        Text("Which trip?").bold()
        VStack(spacing: 0) {
          ForEach(share.trips) { trip in
            if trip.id != share.trips.first?.id { Divider() }
            let on = trip.id == share.tripId
            Button { share.tripId = trip.id } label: {
              HStack(spacing: 12) {
                Image(systemName: on ? "largecircle.fill.circle" : "circle").font(.title2).foregroundColor(on ? Paint.sea : Paint.soft)
                VStack(alignment: .leading, spacing: 2) {
                  Text(trip.title).bold()
                  Text(trip.when).font(.subheadline).foregroundColor(Paint.soft)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
              }
              .padding(12)
              .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(on ? .isSelected : [])
          }
        }
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Paint.line))
      }
    }
  }

  /// A label and what it is, side by side, or one under the other when the words are large.
  private func fact(_ label: String, _ value: String) -> some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 16) {
        Text(label).foregroundColor(Paint.soft).fixedSize()
        Spacer(minLength: 0)
        Text(value).bold().fixedSize()
      }
      VStack(alignment: .leading, spacing: 2) {
        Text(label).foregroundColor(Paint.soft)
        Text(value).bold()
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .accessibilityElement(children: .combine)
  }

  private func note(_ words: String) -> some View {
    Text(words).frame(maxWidth: .infinity, alignment: .leading).padding(12).background(Paint.flag, in: RoundedRectangle(cornerRadius: 14))
  }
}

/// A button as wide as the card. Yellow is the one thing to do on it.
private struct Big: View {
  let label: String
  var plain = false
  var busy = false
  let action: () -> Void

  init(_ label: String, plain: Bool = false, busy: Bool = false, action: @escaping () -> Void) {
    self.label = label
    self.plain = plain
    self.busy = busy
    self.action = action
  }

  var body: some View {
    Button(action: action) {
      HStack(spacing: 10) {
        if busy { ProgressView().tint(Paint.onSun) }
        Text(label).bold()
      }
      .foregroundColor(plain ? Paint.ink : Paint.onSun)
      .padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 52)
      .background(plain ? Paint.gray : Paint.sun, in: Capsule())
    }
    .buttonStyle(.plain)
    .disabled(busy)
  }
}

private struct Tall: PreferenceKey {
  static var defaultValue: CGFloat { 0 }
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// The site's colors, the ones of a sheet when it's dark (web/src/styles.css).
private enum Paint {
  static let ground = of(0xFFFFFF, 0x1B3039), ink = of(0x13262D, 0xEEF4F5), soft = of(0x48606A, 0xA9BDC4), line = of(0xD5DEE1, 0x3D5C69), gray = of(0xEEF3F4, 0x284450)
  static let sea = of(0x0D5566, 0x8FD0DE), sun = of(0xF5BD1F, 0xF5BD1F), onSun = of(0x13262D, 0x13262D), flag = of(0xFDF0C8, 0x453A1C)

  private static func of(_ light: UInt32, _ dark: UInt32) -> Color {
    Color(UIColor { $0.userInterfaceStyle == .dark ? plain(dark) : plain(light) })
  }
  private static func plain(_ hex: UInt32) -> UIColor {
    UIColor(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
  }
}
