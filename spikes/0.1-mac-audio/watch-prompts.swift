// Lists which programs put new windows on screen, to see whether macOS showed a permission prompt.
// Reads owner names and sizes only, which needs no permission. Usage: watch-prompts <seconds>
import CoreGraphics
import Foundation
let seconds = Double(CommandLine.arguments.dropFirst().first ?? "10")!
var seen = Set<Int>(); let start = Date(); var first = true
var open: [Int: String] = [:]
while Date().timeIntervalSince(start) < seconds {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  var now = Set<Int>()
  for w in list {
    guard let id = w[kCGWindowNumber as String] as? Int, let owner = w[kCGWindowOwnerName as String] as? String else { continue }
    now.insert(id)
    if seen.insert(id).inserted && !first {
      let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
      open[id] = owner
      print(String(format: "%6.1fs  opened  %@  %@x%@", Date().timeIntervalSince(start), owner, "\(b["Width"] ?? "?")", "\(b["Height"] ?? "?")"))
    }
  }
  for (id, owner) in open where !now.contains(id) { print(String(format: "%6.1fs  closed  %@", Date().timeIntervalSince(start), owner)); open[id] = nil }
  first = false; fflush(stdout); usleep(150_000)
}
