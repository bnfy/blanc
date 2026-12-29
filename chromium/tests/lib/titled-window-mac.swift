import ApplicationServices
import CoreGraphics
import Foundation
// The windows of process |pid| titled |title|, as one line of JSON. With
// Accessibility each window's size, then the size it settles at when asked to
// be 1 x 1 (AppKit clamps it to the window's minimum), then put back. Without
// it, the on-screen windows' bounds from the window server, whose names need
// Screen Recording. Used by native-recovery-dialog.mjs.
let pid = Int32(CommandLine.arguments[1])!
let title = CommandLine.arguments[2]
var out: [String: Any] = ["accessibility": AXIsProcessTrusted()]

func size(_ w: AXUIElement) -> CGSize? {
  var v: CFTypeRef?
  guard AXUIElementCopyAttributeValue(w, kAXSizeAttribute as CFString, &v) == .success, let value = v else { return nil }
  var s = CGSize.zero
  AXValueGetValue(value as! AXValue, .cgSize, &s)
  return s
}
func setSize(_ w: AXUIElement, _ s: CGSize) {
  var s = s
  if let value = AXValueCreate(.cgSize, &s) { AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, value) }
}

if AXIsProcessTrusted() {
  var found: [[String: Any]] = []
  var list: CFTypeRef?
  if AXUIElementCopyAttributeValue(AXUIElementCreateApplication(pid), kAXWindowsAttribute as CFString, &list) == .success,
     let windows = list as? [AXUIElement] {
    for w in windows {
      var t: CFTypeRef?
      AXUIElementCopyAttributeValue(w, kAXTitleAttribute as CFString, &t)
      guard (t as? String) == title, let opened = size(w) else { continue }
      setSize(w, CGSize(width: 1, height: 1))
      Thread.sleep(forTimeInterval: 0.3)
      let shrunk = size(w) ?? .zero
      setSize(w, opened)
      found.append(["size": [Int(opened.width), Int(opened.height)], "shrunk": [Int(shrunk.width), Int(shrunk.height)]])
    }
  }
  out["windows"] = found
} else {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  // Every window of the process, for a result that finds none: a name is
  // missing when Screen Recording is.
  out["all"] = list.filter { ($0["kCGWindowOwnerPID"] as? Int32) == pid }.map { w -> [String: Any] in
    let b = w["kCGWindowBounds"] as? [String: Double] ?? [:]
    return ["name": w["kCGWindowName"] as? String ?? NSNull(), "layer": w["kCGWindowLayer"] as? Int ?? -1, "size": [Int(b["Width"] ?? 0), Int(b["Height"] ?? 0)]]
  }
  out["windows"] = list.filter { ($0["kCGWindowOwnerPID"] as? Int32) == pid && ($0["kCGWindowName"] as? String) == title }.map { w -> [String: Any] in
    let b = w["kCGWindowBounds"] as? [String: Double] ?? [:]
    return ["size": [Int(b["Width"] ?? 0), Int(b["Height"] ?? 0)]]
  }
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
