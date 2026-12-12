// Turns Hairline icons (https://hairlineui.com/icons, MIT) into custom SF Symbols for Blanc
// for iPhone and iPad. Adapted from Blancmail's native/scripts/hairline-icons/convert.swift
// (bnfy/blanc-mail 5c5da025), which the same owner chose for Blancmail's iPhone app.
//
// Usage: swift convert.swift <vendored icons.json> <hairline-icons.json> <icon list> <output .xcassets>
//
// The vendored file is ios/Blanc/hairline/icons.json, written by
// scripts/build-ios-hairline-icons.mjs: each icon's Outline and Solid drawings on the 16 and
// 20 grids, as Hairline's registry draws them but for the forks' fixes. SF Symbols need
// filled outlines, so each drawing's strokes are outlined with Core Graphics, its masks are
// applied as path booleans, and the result is written as a Template v3.0 symbol (Regular-M
// only). Symbols scale with the font they sit beside, which a plain SVG image would not.
//
// The icon list has one Hairline name per line; a `.fill` suffix asks for the Solid drawing.
// Each becomes `hairline.<name>` (Outline) or `hairline.<name>.fill` (Solid). Every icon is
// drawn on the 16 grid at the table's line width (the forks' 1.4); an icon the table's
// `optical` lists is then scaled about the grid's center and moved down by `dy`.
//
// Run it through `npm run ios:hairline:build`, never by hand.

import CoreGraphics
import Foundation

// MARK: - Template geometry

/// SF Pro's cap height at the template's 100 pt.
let capHeight: CGFloat = 70.459
/// The icon's grid square in template units, Blancmail's: at 112 the ink matched the SF
/// Symbols it replaces, but Hairline drawings read too small beside text (Blancmail's owner,
/// December 1, 2026), so they draw about 15% larger.
let gridUnits: CGFloat = 128
let baselineM: CGFloat = 1126
let leftMargin: CGFloat = 1400

// MARK: - SVG path data

struct PathScanner {
    private let chars: [Character]
    private var i = 0
    init(_ d: String) { chars = Array(d) }

    mutating func skipSeparators() {
        while i < chars.count, chars[i] == " " || chars[i] == "," || chars[i] == "\n" || chars[i] == "\t" { i += 1 }
    }

    mutating func command() -> Character? {
        skipSeparators()
        guard i < chars.count, chars[i].isLetter else { return nil }
        defer { i += 1 }
        return chars[i]
    }

    mutating func hasNumber() -> Bool {
        skipSeparators()
        guard i < chars.count else { return false }
        return chars[i].isNumber || chars[i] == "-" || chars[i] == "." || chars[i] == "+"
    }

    mutating func number() -> CGFloat {
        skipSeparators()
        var s = ""
        var seenDot = false, seenExp = false
        while i < chars.count {
            let c = chars[i]
            if c.isNumber { s.append(c) }
            else if (c == "-" || c == "+") && (s.isEmpty || s.last == "e" || s.last == "E") { s.append(c) }
            else if c == "." && !seenDot && !seenExp { seenDot = true; s.append(c) }
            else if (c == "e" || c == "E") && !seenExp { seenExp = true; s.append(c) }
            else { break }
            i += 1
        }
        guard let v = Double(s) else { fatalError("bad number near \(i): \(String(chars))") }
        return CGFloat(v)
    }

    /// Arc flags may be written without separators ("0 01 5 5").
    mutating func flag() -> Bool {
        skipSeparators()
        defer { i += 1 }
        return chars[i] == "1"
    }
}

/// Appends an SVG elliptical arc (endpoint form) as cubic Béziers.
func addArc(_ path: CGMutablePath, from p0: CGPoint, rx rxIn: CGFloat, ry ryIn: CGFloat, rotation: CGFloat,
            largeArc: Bool, sweep: Bool, to p1: CGPoint) {
    var rx = abs(rxIn), ry = abs(ryIn)
    if rx == 0 || ry == 0 || p0 == p1 { path.addLine(to: p1); return }
    let phi = rotation * .pi / 180
    let cosPhi = cos(phi), sinPhi = sin(phi)
    let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
    let x1p = cosPhi * dx + sinPhi * dy
    let y1p = -sinPhi * dx + cosPhi * dy
    let lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
    if lambda > 1 { rx *= sqrt(lambda); ry *= sqrt(lambda) }
    let num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    let den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    var coef = sqrt(max(0, num / den))
    if largeArc == sweep { coef = -coef }
    let cxp = coef * rx * y1p / ry
    let cyp = -coef * ry * x1p / rx
    let cx = cosPhi * cxp - sinPhi * cyp + (p0.x + p1.x) / 2
    let cy = sinPhi * cxp + cosPhi * cyp + (p0.y + p1.y) / 2
    func angle(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
        atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    }
    let theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    var dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if !sweep && dTheta > 0 { dTheta -= 2 * .pi }
    if sweep && dTheta < 0 { dTheta += 2 * .pi }
    let segments = max(1, Int(ceil(abs(dTheta) / (.pi / 2))))
    let delta = dTheta / CGFloat(segments)
    let t = 4 / 3 * tan(delta / 4)
    var theta = theta1
    func point(_ a: CGFloat) -> CGPoint {
        CGPoint(x: cx + rx * cos(a) * cosPhi - ry * sin(a) * sinPhi,
                y: cy + rx * cos(a) * sinPhi + ry * sin(a) * cosPhi)
    }
    func derivative(_ a: CGFloat) -> CGPoint {
        CGPoint(x: -rx * sin(a) * cosPhi - ry * cos(a) * sinPhi,
                y: -rx * sin(a) * sinPhi + ry * cos(a) * cosPhi)
    }
    for s in 0..<segments {
        let a1 = theta, a2 = theta + delta
        let start = point(a1), end = s == segments - 1 ? p1 : point(a2)
        let d1 = derivative(a1), d2 = derivative(a2)
        path.addCurve(to: end,
                      control1: CGPoint(x: start.x + t * d1.x, y: start.y + t * d1.y),
                      control2: CGPoint(x: end.x - t * d2.x, y: end.y - t * d2.y))
        theta = a2
    }
}

func parsePath(_ d: String) -> CGPath {
    let path = CGMutablePath()
    var scanner = PathScanner(d)
    var current = CGPoint.zero, start = CGPoint.zero
    var command: Character = "M"
    while true {
        if let c = scanner.command() { command = c } else if !scanner.hasNumber() { break }
        switch command {
        case "M":
            current = CGPoint(x: scanner.number(), y: scanner.number()); start = current
            path.move(to: current); command = "L"
        case "L":
            current = CGPoint(x: scanner.number(), y: scanner.number()); path.addLine(to: current)
        case "H":
            current.x = scanner.number(); path.addLine(to: current)
        case "V":
            current.y = scanner.number(); path.addLine(to: current)
        case "C":
            let c1 = CGPoint(x: scanner.number(), y: scanner.number())
            let c2 = CGPoint(x: scanner.number(), y: scanner.number())
            current = CGPoint(x: scanner.number(), y: scanner.number())
            path.addCurve(to: current, control1: c1, control2: c2)
        case "Q":
            let c1 = CGPoint(x: scanner.number(), y: scanner.number())
            current = CGPoint(x: scanner.number(), y: scanner.number())
            path.addQuadCurve(to: current, control: c1)
        case "A":
            let rx = scanner.number(), ry = scanner.number(), rot = scanner.number()
            let large = scanner.flag(), sweep = scanner.flag()
            let end = CGPoint(x: scanner.number(), y: scanner.number())
            addArc(path, from: current, rx: rx, ry: ry, rotation: rot, largeArc: large, sweep: sweep, to: end)
            current = end
        case "Z", "z":
            path.closeSubpath(); current = start
            if !scanner.hasNumber() { continue }
        default:
            fatalError("unsupported path command \(command) in \(d)")
        }
    }
    return path
}

// MARK: - Drawing → region

/// Paint state that SVG inherits down the tree.
struct Style {
    var fill = "none"
    var stroke = "currentColor"
    var strokeWidth: CGFloat
    var lineCap = CGLineCap.round
    var lineJoin = CGLineJoin.round
    /// The apps' line weight over the component's. Widths a drawing sets itself (the cut
    /// that carves a Solid's details, the gap around a slash) and its dots scale by it too,
    /// so they keep their proportion to the line.
    var weight: CGFloat = 1

    func applying(_ a: [String: String]) -> Style {
        var s = self
        if let v = a["fill"] { s.fill = v }
        if let v = a["stroke"] { s.stroke = v }
        if let v = a["stroke-width"], let w = Double(v) { s.strokeWidth = CGFloat(w) * weight }
        if let v = a["stroke-linecap"] { s.lineCap = v == "round" ? .round : v == "square" ? .square : .butt }
        if let v = a["stroke-linejoin"] { s.lineJoin = v == "round" ? .round : v == "bevel" ? .bevel : .miter }
        return s
    }
}

final class Node {
    let name: String
    let attributes: [String: String]
    var children: [Node] = []
    init(name: String, attributes: [String: String]) { self.name = name; self.attributes = attributes }
}

final class TreeBuilder: NSObject, XMLParserDelegate {
    let root = Node(name: "root", attributes: [:])
    private var stack: [Node] = []
    override init() { super.init(); stack = [root] }
    func parser(_ parser: XMLParser, didStartElement name: String, namespaceURI: String?,
                qualifiedName: String?, attributes: [String: String] = [:]) {
        let node = Node(name: name, attributes: attributes)
        stack.last!.children.append(node)
        stack.append(node)
    }
    func parser(_ parser: XMLParser, didEndElement name: String, namespaceURI: String?, qualifiedName: String?) {
        stack.removeLast()
    }
}

func parseTree(_ fragment: String) -> Node {
    let parser = XMLParser(data: Data("<svg>\(fragment)</svg>".utf8))
    let builder = TreeBuilder()
    parser.delegate = builder
    guard parser.parse() else { fatalError("could not parse: \(fragment)") }
    return builder.root.children[0]
}

func shapeGeometry(_ node: Node, dotScale: CGFloat = 1) -> CGPath? {
    let a = node.attributes
    func n(_ k: String) -> CGFloat { CGFloat(Double(a[k] ?? "0") ?? 0) }
    switch node.name {
    case "path": return parsePath(a["d"] ?? "")
    case "circle":
        let r = n("r") * dotScale
        return CGPath(ellipseIn: CGRect(x: n("cx") - r, y: n("cy") - r, width: 2 * r, height: 2 * r), transform: nil)
    case "rect":
        let rect = CGRect(x: n("x"), y: n("y"), width: n("width"), height: n("height"))
        let rx = min(n("rx"), rect.width / 2), ry = min(a["ry"] != nil ? n("ry") : n("rx"), rect.height / 2)
        return rx > 0 ? CGPath(roundedRect: rect, cornerWidth: rx, cornerHeight: ry, transform: nil) : CGPath(rect: rect, transform: nil)
    default: return nil
    }
}

func isInk(_ paint: String) -> Bool { paint != "none" }

/// The region one shape paints: its fill united with its outlined stroke.
func paintedRegion(_ geometry: CGPath, _ style: Style) -> (region: CGPath, paints: [String]) {
    var parts: [CGPath] = []
    var paints: [String] = []
    if isInk(style.fill) { parts.append(geometry); paints.append(style.fill) }
    if isInk(style.stroke) && style.strokeWidth > 0 {
        parts.append(geometry.copy(strokingWithWidth: style.strokeWidth, lineCap: style.lineCap,
                                   lineJoin: style.lineJoin, miterLimit: 4))
        paints.append(style.stroke)
    }
    let region = parts.dropFirst().reduce(parts.first ?? CGMutablePath()) { $0.union($1, using: .winding) }
    return (region, paints)
}

/// A luminance mask as a region: white adds, black removes, in document order.
func maskRegion(_ mask: Node, _ style: Style) -> CGPath {
    var region: CGPath = CGMutablePath()
    let maskStyle = style.applying(mask.attributes)
    for child in mask.children {
        let s = maskStyle.applying(child.attributes)
        guard let geometry = shapeGeometry(child) else { fatalError("unexpected <\(child.name)> in mask") }
        // A black shape with a black stroke removes both; fill and stroke are always one colour here.
        let (shape, paints) = paintedRegion(geometry, s)
        guard let paint = paints.first else { continue }
        precondition(Set(paints).count == 1, "mixed paints in mask")
        switch paint.lowercased() {
        case "#fff", "#ffffff", "white": region = region.union(shape, using: .winding)
        case "#000", "#000000", "black": region = region.subtracting(shape, using: .winding)
        default: fatalError("unexpected mask paint \(paint)")
        }
    }
    return region
}

func region(of node: Node, style: Style, masks: [String: Node]) -> CGPath {
    var result: CGPath = CGMutablePath()
    for child in node.children {
        let s = style.applying(child.attributes)
        switch child.name {
        case "mask": continue
        case "g":
            var group = region(of: child, style: s, masks: masks)
            if let ref = child.attributes["mask"] {
                let id = ref.replacingOccurrences(of: "url(#", with: "").replacingOccurrences(of: ")", with: "")
                guard let mask = masks[id] else { fatalError("missing mask \(id)") }
                group = group.intersection(maskRegion(mask, style), using: .winding)
            }
            result = result.union(group, using: .winding)
        default:
            // A filled circle without a stroke is a dot drawn to the line's weight.
            let dotScale = isInk(s.fill) && !isInk(s.stroke) ? s.weight : 1
            guard let geometry = shapeGeometry(child, dotScale: dotScale) else { fatalError("unexpected <\(child.name)>") }
            let (shape, paints) = paintedRegion(geometry, s)
            precondition(paints.allSatisfy { $0 == "currentColor" }, "unexpected paint \(paints)")
            result = result.union(shape, using: .winding)
        }
    }
    return result
}

func drawingRegion(_ fragment: String, grid: CGFloat, width: CGFloat) -> CGPath {
    let tree = parseTree(fragment)
    var masks: [String: Node] = [:]
    func collect(_ n: Node) {
        if n.name == "mask", let id = n.attributes["id"] { masks[id] = n }
        n.children.forEach(collect)
    }
    collect(tree)
    // Hairline's component draws with stroke-width 1.5 on the 16 grid and 1.75 on the 20.
    // Blanc draws the forks' weight (1.4 on the 16), so widths a drawing sets itself and its
    // dots scale by the same proportion.
    let componentWidth: CGFloat = grid == 16 ? 1.5 : 1.75
    let style = Style(strokeWidth: width, weight: width / componentWidth)
    return region(of: tree, style: style, masks: masks)
}

// MARK: - Symbol output

func fmt(_ v: CGFloat) -> String {
    var s = String(format: "%.3f", Double(v))
    while s.hasSuffix("0") { s.removeLast() }
    if s.hasSuffix(".") { s.removeLast() }
    return s == "-0" ? "0" : s
}

func pathData(_ path: CGPath) -> String {
    var d = ""
    path.applyWithBlock { element in
        let e = element.pointee
        let p = e.points
        switch e.type {
        case .moveToPoint: d += "M\(fmt(p[0].x)) \(fmt(p[0].y))"
        case .addLineToPoint: d += "L\(fmt(p[0].x)) \(fmt(p[0].y))"
        case .addQuadCurveToPoint: d += "Q\(fmt(p[0].x)) \(fmt(p[0].y)) \(fmt(p[1].x)) \(fmt(p[1].y))"
        case .addCurveToPoint:
            d += "C\(fmt(p[0].x)) \(fmt(p[0].y)) \(fmt(p[1].x)) \(fmt(p[1].y)) \(fmt(p[2].x)) \(fmt(p[2].y))"
        case .closeSubpath: d += "Z"
        @unknown default: break
        }
    }
    return d
}

func symbolSVG(_ region: CGPath, grid: CGFloat, source: String) -> String {
    let scale = gridUnits / grid
    // The grid square sits centred on the cap height, the way SF Symbols centre on text.
    let top = -(capHeight / 2) - gridUnits / 2
    var transform = CGAffineTransform(translationX: 0, y: top).scaledBy(x: scale, y: scale)
    let placed = region.copy(using: &transform)!
    let lines = [
        #"<?xml version="1.0" encoding="UTF-8"?>"#,
        #"<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">"#,
        #"<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="3300" height="2200">"#,
        "<!-- \(source). Hairline Icons, MIT, https://hairlineui.com/icons. Generated by ios/scripts/hairline-icons; do not edit by hand. -->",
        " <g id=\"Notes\">",
        #"  <rect height="2200" id="artboard" style="fill:white;opacity:1" width="3300" x="0" y="0"/>"#,
        #"  <text id="template-version" style="stroke:none;fill:black;font-family:sans-serif;font-size:13;" transform="matrix(1 0 0 1 3036 1933)">Template v.3.0</text>"#,
        " </g>",
        " <g id=\"Guides\">",
    ] + [("S", 696.0), ("M", baselineM), ("L", 1556.0)].flatMap { size, y in [
        "  <line id=\"Baseline-\(size)\" style=\"fill:none;stroke:#27AAE1;opacity:1;stroke-width:0.5;\" x1=\"263\" x2=\"3036\" y1=\"\(fmt(y))\" y2=\"\(fmt(y))\"/>",
        "  <line id=\"Capline-\(size)\" style=\"fill:none;stroke:#27AAE1;opacity:1;stroke-width:0.5;\" x1=\"263\" x2=\"3036\" y1=\"\(fmt(y - capHeight))\" y2=\"\(fmt(y - capHeight))\"/>",
    ] } + [
        "  <line id=\"left-margin-Regular-M\" style=\"fill:none;stroke:#00AEEF;stroke-width:0.5;opacity:1.0;\" x1=\"\(fmt(leftMargin))\" x2=\"\(fmt(leftMargin))\" y1=\"\(fmt(baselineM - 95))\" y2=\"\(fmt(baselineM + 24))\"/>",
        "  <line id=\"right-margin-Regular-M\" style=\"fill:none;stroke:#00AEEF;stroke-width:0.5;opacity:1.0;\" x1=\"\(fmt(leftMargin + gridUnits))\" x2=\"\(fmt(leftMargin + gridUnits))\" y1=\"\(fmt(baselineM - 95))\" y2=\"\(fmt(baselineM + 24))\"/>",
        " </g>",
        " <g id=\"Symbols\">",
        "  <g id=\"Regular-M\" transform=\"matrix(1 0 0 1 \(fmt(leftMargin)) \(fmt(baselineM)))\">",
        "   <path d=\"\(pathData(placed))\"/>",
        "  </g>",
        " </g>",
        "</svg>",
    ]
    return lines.joined(separator: "\n") + "\n"
}

func writeSymbol(named name: String, svg: String, into catalog: URL) throws {
    let dir = catalog.appendingPathComponent("\(name).symbolset")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    try svg.write(to: dir.appendingPathComponent("\(name).svg"), atomically: true, encoding: .utf8)
    let contents = """
    {
      "info" : {
        "author" : "xcode",
        "version" : 1
      },
      "symbols" : [
        {
          "filename" : "\(name).svg",
          "idiom" : "universal"
        }
      ]
    }

    """
    try contents.write(to: dir.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
}

// MARK: - Main

let args = CommandLine.arguments
guard args.count == 5 else {
    FileHandle.standardError.write(Data("usage: convert.swift <icons.json> <hairline-icons.json> <icon list> <output.xcassets>\n".utf8))
    exit(2)
}
let vendored = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: args[1]))) as! [String: Any]
let drawings = vendored["icons"] as! [String: [String: String]]
let table = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: args[2]))) as! [String: Any]
let lineWidth = CGFloat((table["weight"] as! [String: Any])["line"] as! Double)
let optical = (table["optical"] as? [String: [String: Any]]) ?? [:]
let wanted = try String(contentsOfFile: args[3], encoding: .utf8)
    .split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
let catalog = URL(fileURLWithPath: args[4])
try? FileManager.default.removeItem(at: catalog)
try FileManager.default.createDirectory(at: catalog, withIntermediateDirectories: true)
try #"{"info":{"author":"xcode","version":1}}"#.write(to: catalog.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)

for entry in wanted.sorted() {
    let solid = entry.hasSuffix(".fill")
    let name = solid ? String(entry.dropLast(5)) : entry
    guard let set = drawings[name], let fragment = set[solid ? "s16" : "o16"] else {
        FileHandle.standardError.write(Data("no vendored Hairline icon named \(name)\n".utf8)); exit(1)
    }
    var region = drawingRegion(fragment, grid: 16, width: lineWidth)
    if let adjust = optical[name], let scale = adjust["scale"] as? Double {
        let dy = CGFloat(adjust["dy"] as? Double ?? 0)
        var transform = CGAffineTransform(translationX: 8, y: 8 + dy).scaledBy(x: scale, y: scale).translatedBy(x: -8, y: -8)
        region = region.copy(using: &transform)!
    }
    try writeSymbol(named: "hairline.\(entry)", svg: symbolSVG(region, grid: 16, source: "\(name), \(solid ? "solid" : "outline")"), into: catalog)
}
print("wrote \(wanted.count) symbols into \(catalog.path)")
