// 在 macOS 14 或更新版本上，用本机 Vision 把大图做成封面贴纸：
//
//   swift scripts/cutouts.swift public/photos/foguang/02.jpg public/cutouts/foguang
//   swift scripts/cutouts.swift 照片 输出路径前缀 --crop 0.1,0.2,0.9,1 --instances 1,2
//   swift scripts/cutouts.swift --sheet /private/tmp/cutouts-sheet.png
//
// 裁切从原图左上角起量，依次为 x0,y0,x1,y1，值为 0–1。默认保留 Vision 找到的
// 所有实例。写 --instances 时只保留指定编号（从 1 开始），脚本会打印检测到的编号。
// 本机 Vision 无法运行时，可以用 --outline 'x0,y0 x1,y1 …' 明确传入人工描出的
// 闭合轮廓。点也从左上起量，坐标相对于裁切后的照片。多条轮廓用分号隔开，
// 内圈可以挖空。这个模式直接用人工遮罩。
// --add 同样写法的多边形：并进 Vision 遮罩（台基、踏步、一点地面，下沿就是这条边，不再坑坑洼洼）。
// --keep 同样写法的多边形：只留遮罩落在多边形里的部分（先并 --add，再按 --keep 收）。
// --bare 同样写法的多边形：也并进遮罩，但只描一圈细淡的边（悬空寺撑楼的细木柱：粗白边会连成一排白齿）。
// --stroke 描边宽度的倍数（默认 1），--shadow 落影浓淡的倍数（默认 1）：2026-12-13 起做“细边、轻影”对照样片用。
// --paint 另一张同尺寸的图：遮罩按原图取，贴纸里画这张（稷王庙、开化寺的白描线稿就是这样做的），配 --grade 0。
// 输出前缀不带扩展名。按遮罩外接框等比缩放，加描边和阴影后最多 960×480 像素（2026-12-11 起，原来 360×240；
// 封面上主角最高 150 像素，两倍屏要 300 像素才清楚）。描边、阴影、留边按高度等比放大。
// 统一调色（2026-12-11）：按殿身像素的亮度 1%–99% 拉开一点对比（六成力度），饱和度压到 0.9，略偏暖，
// 免得各张照片明暗冷暖差太多。--grade 0 不调。
// 优先用 ImageIO 写透明 WebP，回读失败时用 PNG。PNG 超过 400 KiB 时先量化
// 调色板，再试高 400 像素的版本。描边色和阴影的透明度单独保留。
// macOS 的 ImageIO 写不了 WebP（2026-12 实测），所以实际出 PNG，再用 scripts/cutouts-webp.mjs 借 Chrome 转成 WebP。
// 每次 swift 运行都要现编译十几秒；批量做时先 swiftc -O scripts/cutouts.swift -o 临时目录/cutouts 编一次。
// --sheet 从仓库根目录运行，读取 data/cutouts.json 和 data/units.json，生成检查用总览。
import AppKit
import CoreText
import ImageIO
import UniformTypeIdentifiers
import Vision
import zlib

struct CutoutError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
let gray = CGColorSpaceCreateDeviceGray()
let webp = UTType.webP.identifier
let png = UTType.png.identifier

func url(_ path: String) -> URL { URL(fileURLWithPath: path) }

func bitmap(_ w: Int, _ h: Int, grayMask: Bool = false) -> CGContext {
  CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
            space: grayMask ? gray : srgb,
            bitmapInfo: grayMask ? CGImageAlphaInfo.none.rawValue : CGImageAlphaInfo.premultipliedLast.rawValue)!
}

func readImage(_ path: String) throws -> CGImage {
  guard let source = CGImageSourceCreateWithURL(url(path) as CFURL, nil),
        let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
          kCGImageSourceCreateThumbnailFromImageAlways: true,
          kCGImageSourceCreateThumbnailWithTransform: true
        ] as CFDictionary) else { throw CutoutError("读不了图片 \(path)") }
  return image
}

func encode(_ image: CGImage, type: String, quality: Double? = nil) -> Data? {
  let data = NSMutableData()
  guard let output = CGImageDestinationCreateWithData(data, type as CFString, 1, nil) else { return nil }
  let options = quality.map { [kCGImageDestinationLossyCompressionQuality: $0] as CFDictionary }
  CGImageDestinationAddImage(output, image, options)
  return CGImageDestinationFinalize(output) ? data as Data : nil
}

func alphaCorners(_ image: CGImage) -> Bool {
  let context = bitmap(image.width, image.height)
  context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
  let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
  let middle = image.height / 2 * context.bytesPerRow
  return pixels[3] == 0 && pixels[middle + (image.width - 1) * 4 + 3] == 0
}

func webpData(_ image: CGImage) -> Data? {
  guard (CGImageDestinationCopyTypeIdentifiers() as? [String])?.contains(webp) == true,
        let data = encode(image, type: webp, quality: 0.8),
        let source = CGImageSourceCreateWithData(data as CFData, nil),
        CGImageSourceGetType(source) as String? == webp,
        let decoded = CGImageSourceCreateImageAtIndex(source, 0, nil),
        alphaCorners(decoded) else { return nil }
  return data
}

struct ColorBin {
  var count = 0
  var sums = [0, 0, 0]
  var rgb: [Int] { sums.map { $0 / count } }
}

// 按颜色跨度最大的一轴找中位点，尽量让两半各占照片的一半像素。
struct ColorBox {
  let keys: [Int]
  let axis: Int
  let weight: Int
  let score: Int

  init(_ keys: [Int], bins: [Int: ColorBin]) {
    self.keys = keys
    var lower = [31, 31, 31], upper = [0, 0, 0], total = 0
    for key in keys {
      for c in 0..<3 {
        let value = (key >> (10 - c * 5)) & 31
        lower[c] = min(lower[c], value)
        upper[c] = max(upper[c], value)
      }
      total += bins[key]!.count
    }
    let spans = (0..<3).map { upper[$0] - lower[$0] }
    axis = spans.indices.max(by: { spans[$0] < spans[$1] })!
    weight = total
    score = keys.count > 1 ? spans[axis] * total : 0
  }
}

func bigEndian(_ number: UInt32) -> Data {
  var value = number.bigEndian
  return withUnsafeBytes(of: &value) { Data($0) }
}

func pngChunk(_ name: String, _ bytes: Data) -> Data {
  let payload = Data(name.utf8) + bytes
  let checksum = payload.withUnsafeBytes { crc32(0, $0.bindMemory(to: UInt8.self).baseAddress, UInt32($0.count)) }
  return bigEndian(UInt32(bytes.count)) + payload + bigEndian(UInt32(checksum))
}

// PNG 的索引色可以带透明度。用系统 zlib 打包，这里只写需要的几个 PNG 数据块。
func indexedPNG(_ image: CGImage, colors: Int) throws -> Data {
  let w = image.width, h = image.height
  let context = bitmap(w, h)
  context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
  let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
  let shadeLevels = [UInt8(0)] + (1...23).map { UInt8($0 * 2) }
  let edgeLevels = (4...21).map { UInt8($0 * 12 + 1) }
  let whiteIndex = shadeLevels.count + edgeLevels.count
  let alphaLevels = shadeLevels + edgeLevels
  let alphaIndices = (0..<255).map { alpha in
    alphaLevels.indices.min { abs(Int(alphaLevels[$0]) - alpha) < abs(Int(alphaLevels[$1]) - alpha) }!
  }
  var transparency = Data(alphaLevels)
  var palette = Data([0, 0, 0])
  for _ in shadeLevels.dropFirst() { palette.append(contentsOf: [58, 42, 26]) }
  for _ in edgeLevels { palette.append(contentsOf: [255, 253, 249]) }
  palette.append(contentsOf: [255, 253, 249])
  // 调色板后面的颜色默认为全不透明。
  transparency.append(255)

  var lookup = [Int](repeating: 0, count: w * h)
  var bins = [Int: ColorBin]()
  for y in 0..<h {
    for x in 0..<w {
      let pixel = pixels + y * context.bytesPerRow + x * 4
      let alpha = pixel[3]
      let i = y * w + x
      if alpha < 255 {
        lookup[i] = -1 - alphaIndices[Int(alpha)]
      } else if pixel[0] == 255 && pixel[1] == 253 && pixel[2] == 249 {
        lookup[i] = -1 - whiteIndex
      } else {
        let key = (Int(pixel[0]) >> 3) << 10 | (Int(pixel[1]) >> 3) << 5 | (Int(pixel[2]) >> 3)
        lookup[i] = key
        var bin = bins[key] ?? ColorBin()
        bin.count += 1
        for c in 0..<3 { bin.sums[c] += Int(pixel[c]) }
        bins[key] = bin
      }
    }
  }

  var boxes = bins.isEmpty ? [] : [ColorBox(bins.keys.sorted(), bins: bins)]
  while boxes.count < min(colors, 255 - whiteIndex),
        let i = boxes.indices.max(by: { boxes[$0].score < boxes[$1].score }), boxes[i].score > 0 {
    let box = boxes.remove(at: i)
    let shift = 10 - box.axis * 5
    let sorted = box.keys.sorted {
      let a = ($0 >> shift) & 31, b = ($1 >> shift) & 31
      return a == b ? $0 < $1 : a < b
    }
    var split = 1, total = bins[sorted[0]]!.count
    while total * 2 < box.weight && split < sorted.count - 1 {
      total += bins[sorted[split]]!.count
      split += 1
    }
    boxes.append(ColorBox(Array(sorted[..<split]), bins: bins))
    boxes.append(ColorBox(Array(sorted[split...]), bins: bins))
  }
  var indices = [Int: UInt8]()
  for box in boxes {
    var sums = [0, 0, 0]
    let index = UInt8(palette.count / 3)
    for key in box.keys {
      indices[key] = index
      let bin = bins[key]!
      for c in 0..<3 { sums[c] += bin.sums[c] }
    }
    palette.append(contentsOf: sums.map { UInt8(($0 + box.weight / 2) / box.weight) })
  }

  var scanlines = [UInt8](repeating: 0, count: (w + 1) * h)
  for y in 0..<h {
    for x in 0..<w {
      let key = lookup[y * w + x]
      scanlines[y * (w + 1) + x + 1] = key < 0 ? UInt8(-1 - key) : indices[key]!
    }
  }
  var length = compressBound(uLong(scanlines.count))
  var compressed = [UInt8](repeating: 0, count: Int(length))
  guard compress2(&compressed, &length, scanlines, uLong(scanlines.count), Z_BEST_COMPRESSION) == Z_OK else {
    throw CutoutError("PNG 压缩失败")
  }
  let header = bigEndian(UInt32(w)) + bigEndian(UInt32(h)) + Data([8, 3, 0, 0, 0])
  return Data([137, 80, 78, 71, 13, 10, 26, 10]) + pngChunk("IHDR", header) + pngChunk("sRGB", Data([0]))
    + pngChunk("PLTE", palette) + pngChunk("tRNS", transparency)
    + pngChunk("IDAT", Data(compressed.prefix(Int(length)))) + pngChunk("IEND", Data())
}

func setOfInstances(_ raw: String) throws -> IndexSet {
  let numbers = raw.split(separator: ",", omittingEmptySubsequences: false)
  let ids = numbers.compactMap { Int($0) }
  guard ids.count == numbers.count, ids.allSatisfy({ $0 > 0 }) else {
    throw CutoutError("--instances 要写成从 1 开始的编号，例如 1,2")
  }
  return IndexSet(ids)
}

func visionMask(_ image: CGImage, instances: IndexSet?) throws -> CGContext {
  let request = VNGenerateForegroundInstanceMaskRequest()
  let handler = VNImageRequestHandler(cgImage: image)
  try handler.perform([request])
  guard let result = request.results?.first, !result.allInstances.isEmpty else {
    throw CutoutError("Vision 没找到前景")
  }
  let available = result.allInstances
  FileHandle.standardError.write(Data("Vision 找到的实例：\(Array(available))\n".utf8))
  let selected = instances ?? available
  guard selected.isSubset(of: available) else { throw CutoutError("所选编号不在 Vision 的结果中") }
  let mask = try result.generateScaledMaskForImage(forInstances: selected, from: handler)
  CVPixelBufferLockBaseAddress(mask, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
  let format = CVPixelBufferGetPixelFormatType(mask)
  guard format == kCVPixelFormatType_OneComponent32Float || format == kCVPixelFormatType_OneComponent8,
        CVPixelBufferGetWidth(mask) == image.width, CVPixelBufferGetHeight(mask) == image.height,
        let base = CVPixelBufferGetBaseAddress(mask) else { throw CutoutError("Vision 返回了不支持的遮罩格式") }
  let context = bitmap(image.width, image.height, grayMask: true)
  let output = context.data!.assumingMemoryBound(to: UInt8.self)
  for y in 0..<image.height {
    let line = base.advanced(by: y * CVPixelBufferGetBytesPerRow(mask))
    let row = output + y * context.bytesPerRow
    if format == kCVPixelFormatType_OneComponent8 {
      row.update(from: line.assumingMemoryBound(to: UInt8.self), count: image.width)
    } else {
      let values = line.assumingMemoryBound(to: Float.self)
      for x in 0..<image.width { row[x] = UInt8((255 * max(0, min(1, values[x]))).rounded()) }
    }
  }
  return context
}

func fractions(_ raw: String, count: Int) throws -> [Double] {
  let values = raw.split(separator: ",", omittingEmptySubsequences: false).compactMap { Double($0) }
  guard values.count == count, raw.split(separator: ",", omittingEmptySubsequences: false).count == count,
        values.allSatisfy({ (0...1).contains($0) }) else { throw CutoutError("需要 \(count) 个逗号分隔的 0–1 比例") }
  return values
}

func cropImage(_ image: CGImage, using raw: String) throws -> CGImage {
  let c = try fractions(raw, count: 4)
  let x = c[0] * Double(image.width), y = c[1] * Double(image.height)
  let w = (c[2] - c[0]) * Double(image.width), h = (c[3] - c[1]) * Double(image.height)
  guard w > 0, h > 0, let cropped = image.cropping(to: CGRect(x: x, y: y, width: w, height: h).integral) else {
    throw CutoutError("裁切须满足 x0 < x1、y0 < y1")
  }
  return cropped
}

func outlineMask(_ image: CGImage, outline: String) throws -> CGContext {
  let context = bitmap(image.width, image.height, grayMask: true)
  let polygon = CGMutablePath()
  for loop in outline.split(separator: ";", omittingEmptySubsequences: false) {
    let points = try loop.split(whereSeparator: \.isWhitespace).map { try fractions(String($0), count: 2) }
    guard points.count >= 3 else { throw CutoutError("每条人工轮廓至少要三个点") }
    polygon.addLines(between: points.map {
      CGPoint(x: $0[0] * Double(image.width), y: (1 - $0[1]) * Double(image.height))
    })
    polygon.closeSubpath()
  }
  context.setFillColor(gray: 1, alpha: 1)
  context.addPath(polygon)
  context.fillPath(using: .evenOdd)
  return context
}

func maskBounds(_ mask: CGContext) throws -> CGRect {
  let pixels = mask.data!.assumingMemoryBound(to: UInt8.self)
  var left = mask.width, top = mask.height, right = 0, bottom = 0
  for y in 0..<mask.height {
    for x in 0..<mask.width where pixels[y * mask.bytesPerRow + x] >= 16 {
      left = min(left, x)
      right = max(right, x + 1)
      top = min(top, y)
      bottom = max(bottom, y + 1)
    }
  }
  guard left < right, top < bottom else { throw CutoutError("遮罩没有可用像素") }
  return CGRect(x: left, y: top, width: right - left, height: bottom - top)
}

// 圆形结构元把遮罩往外扩五像素。后面用一组短权重平滑描边，消掉锯齿。
func expanded(_ mask: [Float], width: Int, height: Int, radius: Int = 5) -> [Float] {
  var result = [Float](repeating: 0, count: mask.count)
  for dy in -radius...radius {
    let dxMax = Int(sqrt(Double(radius * radius - dy * dy)))
    for dx in -dxMax...dxMax {
      for y in max(0, -dy)..<min(height, height - dy) {
        let row = y * width
        let source = (y + dy) * width + dx
        for x in max(0, -dx)..<min(width, width - dx) {
          result[row + x] = max(result[row + x], mask[source + x])
        }
      }
    }
  }
  return result
}

func blurred(_ mask: [Float], width: Int, height: Int, weights: [Float]) -> [Float] {
  let radius = weights.count / 2
  var horizontal = [Float](repeating: 0, count: mask.count)
  var result = horizontal
  for y in 0..<height {
    let row = y * width
    for x in 0..<width {
      for d in max(-radius, -x)...min(radius, width - 1 - x) {
        horizontal[row + x] += mask[row + x + d] * weights[d + radius]
      }
    }
  }
  for y in 0..<height {
    let row = y * width
    for d in max(-radius, -y)...min(radius, height - 1 - y) {
      let source = (y + d) * width
      let weight = weights[d + radius]
      for x in 0..<width { result[row + x] += horizontal[source + x] * weight }
    }
  }
  return result
}

var strokeScale = 1.0
var shadowScale: Float = 1

func sticker(_ photo: CGImage, _ mask: CGImage, bounds: CGRect, maxHeight: Int, grade: Bool = true,
             bare: CGImage? = nil) -> CGImage {
  let unit = Double(maxHeight) / 240 // 原来按 240 高定的描边、阴影、留边，按这个倍数放大
  let padding = 18.0 * unit
  let scale = min((Double(maxHeight) * 2 - 2 * padding) / bounds.width, (Double(maxHeight) - 2 * padding) / bounds.height)
  let placement = CGRect(x: padding, y: padding, width: max(1, (bounds.width * scale).rounded()),
                         height: max(1, (bounds.height * scale).rounded()))
  let w = Int(placement.width + 2 * padding), h = Int(placement.height + 2 * padding)
  let rgb = bitmap(w, h)
  let alpha = bitmap(w, h, grayMask: true)
  rgb.interpolationQuality = .high
  alpha.interpolationQuality = .high
  rgb.draw(photo.cropping(to: bounds)!, in: placement)
  alpha.draw(mask.cropping(to: bounds)!, in: placement)

  let grayPixels = alpha.data!.assumingMemoryBound(to: UInt8.self)
  let pixels = rgb.data!.assumingMemoryBound(to: UInt8.self)
  var silhouette = [Float](repeating: 0, count: w * h)
  for y in 0..<h {
    for x in 0..<w { silhouette[y * w + x] = Float(grayPixels[y * alpha.bytesPerRow + x]) / 255 }
  }
  if grade { gradePixels(pixels, rgb.bytesPerRow, silhouette, w, h) }
  // --bare 的部分不进粗描边，只另描一圈细而淡的边
  var thick = silhouette, thin = [Float](repeating: 0, count: w * h)
  if let bare {
    let b = bitmap(w, h, grayMask: true)
    b.interpolationQuality = .high
    b.draw(bare.cropping(to: bounds)!, in: placement)
    let bp = b.data!.assumingMemoryBound(to: UInt8.self)
    var raw = [Float](repeating: 0, count: w * h)
    for y in 0..<h {
      for x in 0..<w { raw[y * w + x] = Float(bp[y * b.bytesPerRow + x]) / 255 }
    }
    // 多边形往外扩两像素：柱子边上半透明的一圈也不进粗描边，免得粗边以半透明的样子又冒出来
    let cover = expanded(raw, width: w, height: h, radius: max(2, Int((1.5 * unit).rounded())))
    for i in 0..<raw.count {
      thin[i] = silhouette[i] * cover[i]
      thick[i] = silhouette[i] * (1 - cover[i])
    }
  }
  var edge = blurred(expanded(thick, width: w, height: h, radius: max(1, Int((5 * unit * strokeScale).rounded()))), width: w, height: h,
                     weights: [0.1, 0.8, 0.1])
  if bare != nil {
    let fine = blurred(expanded(thin, width: w, height: h, radius: max(1, Int((0.8 * unit).rounded()))), width: w, height: h,
                       weights: [0.25, 0.5, 0.25])
    for i in 0..<edge.count { edge[i] = max(edge[i], 0.6 * fine[i]) }
  }
  let g = Int((12 * unit).rounded()), gs = Float(32 * unit * unit)
  let gaussian = (-g...g).map { expf(-Float($0 * $0) / gs) }
  let sum = gaussian.reduce(0, +)
  let shade = blurred(zip(edge, silhouette).map { max($0, $1) }, width: w, height: h, weights: gaussian.map { $0 / sum })

  // 每个颜色乘上各层最终可见的不透明度，直接写成预乘 RGBA。
  let white: [Float] = [255, 253, 249]
  let shadow: [Float] = [58, 42, 26]
  for y in 0..<h {
    for x in 0..<w {
      let i = y * w + x, p = y * rgb.bytesPerRow + x * 4
      let a = silhouette[i]
      let b = (1 - a) * edge[i]
      let lift = Int((2 * unit).rounded())
      let s: Float = y >= lift ? (1 - a - b) * shade[i - lift * w] * 0.18 * shadowScale : 0
      for c in 0..<3 {
        let value = a * Float(pixels[p + c]) + b * white[c] + s * shadow[c]
        pixels[p + c] = UInt8(max(0, min(255, value.rounded())))
      }
      pixels[p + 3] = UInt8(max(0, min(255, (255 * (a + b + s)).rounded())))
    }
  }
  return rgb.makeImage()!
}

/// 统一调色：只看殿身（遮罩不透明）的像素
func gradePixels(_ pixels: UnsafeMutablePointer<UInt8>, _ stride: Int, _ alpha: [Float], _ w: Int, _ h: Int) {
  var hist = [Int](repeating: 0, count: 256)
  var total = 0
  for y in 0..<h {
    for x in 0..<w where alpha[y * w + x] > 0.5 {
      let p = y * stride + x * 4
      let l = (299 * Int(pixels[p]) + 587 * Int(pixels[p + 1]) + 114 * Int(pixels[p + 2])) / 1000
      hist[l] += 1
      total += 1
    }
  }
  guard total > 100 else { return }
  func pct(_ q: Double) -> Float {
    var acc = 0
    for (i, c) in hist.enumerated() {
      acc += c
      if Double(acc) >= q * Double(total) { return Float(i) }
    }
    return 255
  }
  let strength: Float = 0.6
  let lo = pct(0.01) * strength, hi = 255 - (255 - pct(0.99)) * strength
  let span = max(40, hi - lo)
  let warm: [Float] = [1.03, 1.0, 0.95]
  for y in 0..<h {
    for x in 0..<w where alpha[y * w + x] > 0 {
      let p = y * stride + x * 4
      var c = (0..<3).map { (Float(pixels[p + $0]) - lo) / span * 255 }
      let l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
      c = c.map { l + ($0 - l) * 0.9 }
      for k in 0..<3 { pixels[p + k] = UInt8(max(0, min(255, (c[k] * warm[k]).rounded()))) }
    }
  }
}

struct CutoutList: Decodable {
  struct Entry: Decodable { let file: String }
  let units: [String: Entry]
}
struct Unit: Decodable { let id: String; let name: String }

func sheet(_ path: String) throws {
  let decoder = JSONDecoder()
  let entries = try decoder.decode(CutoutList.self, from: Data(contentsOf: url("data/cutouts.json"))).units
  let units = try decoder.decode([Unit].self, from: Data(contentsOf: url("data/units.json")))
  let included = units.filter { entries[$0.id] != nil }
  guard !included.isEmpty else { throw CutoutError("清单没有可预览的贴纸") }
  let columns = 4, cellWidth = 382, cellHeight = 277
  let w = columns * cellWidth, h = (included.count + columns - 1) / columns * cellHeight
  let context = bitmap(w, h)
  context.setFillColor(red: 239.0/255, green: 232.0/255, blue: 219.0/255, alpha: 1)
  context.fill(CGRect(x: 0, y: 0, width: w, height: h))
  for (i, unit) in included.enumerated() {
    let image = try readImage("public/" + entries[unit.id]!.file)
    let left = i % columns * cellWidth, bottom = h - (i / columns + 1) * cellHeight
    let rect = CGRect(x: left + (cellWidth - image.width) / 2, y: bottom + 29 + (240 - image.height) / 2,
                      width: image.width, height: image.height)
    context.draw(image, in: rect)
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: unit.name, attributes: [
      .font: NSFont.systemFont(ofSize: 15), .foregroundColor: NSColor(srgbRed: 0.23, green: 0.16, blue: 0.1, alpha: 1)
    ]))
    let textWidth = CTLineGetTypographicBounds(line, nil, nil, nil)
    context.textPosition = CGPoint(x: Double(left) + (Double(cellWidth) - textWidth) / 2, y: Double(bottom + 11))
    CTLineDraw(line, context)
  }
  guard let data = encode(context.makeImage()!, type: png) else { throw CutoutError("总览 PNG 写入失败") }
  try data.write(to: url(path), options: .atomic)
}

func run(_ args: [String]) throws {
  if args.count == 2, args[0] == "--sheet" {
    try sheet(args[1])
    return
  }
  guard args.count >= 2, args.count.isMultiple(of: 2) else {
    throw CutoutError("用法见 scripts/cutouts.swift 开头的注释")
  }
  var photo = try readImage(args[0])
  var crop: String?, outline: String?, instances: IndexSet?, grade = true, paint: String?, keep: String?, add: String?, bare: String?
  for i in stride(from: 2, to: args.count, by: 2) {
    let value = args[i + 1]
    switch args[i] {
    case "--crop": crop = value
    case "--instances": instances = try setOfInstances(value)
    case "--outline": outline = value
    case "--grade": grade = value != "0"
    case "--paint": paint = value
    case "--keep": keep = value
    case "--add": add = value
    case "--bare": bare = value
    case "--stroke": strokeScale = Double(value) ?? 1
    case "--shadow": shadowScale = Float(value) ?? 1
    default: throw CutoutError("未知参数 \(args[i])")
    }
  }
  if let crop { photo = try cropImage(photo, using: crop) }
  // --paint：遮罩仍按原图取，贴纸里画的换成另一张同尺寸的图（示意渲染做成白描时用）
  var painted = photo
  if let paint {
    painted = try readImage(paint)
    if let crop { painted = try cropImage(painted, using: crop) }
    guard painted.width == photo.width, painted.height == photo.height else { throw CutoutError("--paint 的图要和原图一样大") }
  }
  let mask: CGContext
  var bareImage: CGImage?
  if let outline {
    guard instances == nil else { throw CutoutError("人工轮廓不能和 Vision 实例编号一起用") }
    mask = try outlineMask(photo, outline: outline)
  } else {
    mask = try visionMask(photo, instances: instances)
    // --add：把多边形里的部分并进遮罩（台基、踏步、地面这类 Vision 抠得坑坑洼洼的地方），再由 --keep 收边
    if let add {
      let region = try outlineMask(photo, outline: add)
      let m = mask.data!.assumingMemoryBound(to: UInt8.self), r = region.data!.assumingMemoryBound(to: UInt8.self)
      for y in 0..<mask.height {
        for x in 0..<mask.width {
          let i = y * mask.bytesPerRow + x
          m[i] = max(m[i], r[y * region.bytesPerRow + x])
        }
      }
    }
    // --bare：并进遮罩，记下来给 sticker 少画描边
    if let bare {
      let region = try outlineMask(photo, outline: bare)
      bareImage = region.makeImage()
      let m = mask.data!.assumingMemoryBound(to: UInt8.self), r = region.data!.assumingMemoryBound(to: UInt8.self)
      for y in 0..<mask.height {
        for x in 0..<mask.width {
          let i = y * mask.bytesPerRow + x
          m[i] = max(m[i], r[y * region.bytesPerRow + x])
        }
      }
    }
    // --keep：Vision 的遮罩只留多边形里面那部分（去掉粘在殿旁的邻房），边缘仍是 Vision 的
    if let keep {
      let region = try outlineMask(photo, outline: keep)
      let m = mask.data!.assumingMemoryBound(to: UInt8.self), r = region.data!.assumingMemoryBound(to: UInt8.self)
      for y in 0..<mask.height {
        for x in 0..<mask.width {
          let i = y * mask.bytesPerRow + x
          m[i] = UInt8(Int(m[i]) * Int(r[y * region.bytesPerRow + x]) / 255)
        }
      }
    }
  }
  let bounds = try maskBounds(mask)
  let maskImage = mask.makeImage()!
  var image = sticker(painted, maskImage, bounds: bounds, maxHeight: 480, grade: grade, bare: bareImage)
  var data: Data
  let ext: String
  if let web = webpData(image) {
    ext = "webp"
    data = web
  } else {
    ext = "png"
    let limit = 400_000
    guard let full = encode(image, type: png) else { throw CutoutError("PNG 写入失败") }
    data = full
    if data.count > limit { data = try indexedPNG(image, colors: 216) }
    if data.count > limit {
      image = sticker(painted, maskImage, bounds: bounds, maxHeight: 400, grade: grade, bare: bareImage)
      guard let small = encode(image, type: png) else { throw CutoutError("PNG 写入失败") }
      data = small.count <= limit ? small : try indexedPNG(image, colors: 216)
      if data.count > limit { data = try indexedPNG(image, colors: 128) }
    }
  }
  let path = "\(args[1]).\(ext)"
  try data.write(to: url(path), options: .atomic)
  print("\(path)\t\(image.width)\t\(image.height)\t\(data.count)")
}

do {
  try run(Array(CommandLine.arguments.dropFirst()))
} catch {
  FileHandle.standardError.write(Data("抠图失败：\(error.localizedDescription)\n".utf8))
  exit(1)
}
