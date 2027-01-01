import SwiftUI
import UIKit

// Wanderment in other apps' share sheets: a card that comes up over them, for picking which trip something goes to. What's sent waits on the trip until a planner
// adds it (server/src/sharing.ts). The owner's choice, 1 January 2027: nothing is sent until Send is pressed (over sending it to the next trip right away).
// iOS starts it by this class's name (plugins/withShareExtension.js).
class ShareViewController: UIViewController {
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
    let share = Share(from: items.flatMap { $0.attachments ?? [] }) { [weak self] in
      self?.extensionContext?.completeRequest(returningItems: nil)
    }
    let card = UIHostingController(rootView: ShareCard(share: share))
    card.view.backgroundColor = .clear
    card.view.translatesAutoresizingMaskIntoConstraints = false
    addChild(card)
    view.addSubview(card.view)
    NSLayoutConstraint.activate([
      card.view.topAnchor.constraint(equalTo: view.topAnchor),
      card.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      card.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      card.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
    card.didMove(toParent: self)
  }
}
