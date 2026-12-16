import CoreGraphics
import Foundation
// The largest on-screen, layer-0 window of a process, skipping the fixture's
// about:blank#blanc-hold window. Prints every candidate to stderr.
let pid = Int32(CommandLine.arguments[1])!
let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
var best: (Int, Double) = (0, 0)
for w in l where (w["kCGWindowOwnerPID"] as? Int32) == pid && (w["kCGWindowLayer"] as? Int) == 0 {
  let name = w["kCGWindowName"] as? String ?? ""
  let b = w["kCGWindowBounds"] as? [String: Double] ?? [:]
  let area = (b["Width"] ?? 0) * (b["Height"] ?? 0)
  FileHandle.standardError.write("\(w["kCGWindowNumber"] ?? 0) \(name) \(b["Width"] ?? 0)x\(b["Height"] ?? 0)\n".data(using: .utf8)!)
  if name.contains("blanc-hold") { continue }
  if area > best.1 { best = (w["kCGWindowNumber"] as? Int ?? 0, area) }
}
print(best.0)
