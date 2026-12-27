// Independent RAW development through Apple's Core Image. Build and call
// via camera-check.py on macOS. No LibRaw or Svelo pixels enter this path.
import Foundation
import CoreImage
import CoreGraphics

struct Job: Decodable {
    let id: String
    let path: String
    let flat: String?
    let points: [[Double]]
}

struct Run: Decodable {
    let jobs: [Job]
    let radius: Int
}

struct Reading: Encodable {
    let decoder: String
    let width, height: Int
    let kelvin, tint: Float
    let samples: [[Double]]
}

let run = try JSONDecoder().decode(Run.self, from: FileHandle.standardInput.readDataToEndOfFile())
let space = CGColorSpace(name: CGColorSpace.extendedLinearDisplayP3)!
let context = CIContext(options: [.workingColorSpace: space, .workingFormat: CIFormat.RGBAf,
                                  .cacheIntermediates: false])
let gray = 21

func filter(_ path: String) -> CIRAWFilter {
    guard let f = CIRAWFilter(imageURL: URL(fileURLWithPath: path)) else { fatalError("Unsupported RAW \(path)") }
    f.isDraftModeEnabled = false
    f.scaleFactor = 1
    f.exposure = 0
    f.baselineExposure = 0
    f.shadowBias = 0
    f.boostAmount = 0
    f.boostShadowAmount = 0
    f.isGamutMappingEnabled = false
    if #available(macOS 26.0, *), f.isHighlightRecoverySupported { f.isHighlightRecoveryEnabled = false }
    if f.isLensCorrectionSupported { f.isLensCorrectionEnabled = false }
    if f.isColorNoiseReductionSupported { f.colorNoiseReductionAmount = 0 }
    if f.isLuminanceNoiseReductionSupported { f.luminanceNoiseReductionAmount = 0 }
    if f.isContrastSupported { f.contrastAmount = 0 }
    if f.isSharpnessSupported { f.sharpnessAmount = 0 }
    if f.isDetailSupported { f.detailAmount = 0 }
    if f.isMoireReductionSupported { f.moireReductionAmount = 0 }
    if f.isLocalToneMapSupported { f.localToneMapAmount = 0 }
    if f.isDespeckleSupported { f.despeckleAmount = 0 }
    return f
}

func patches(_ f: CIRAWFilter, _ points: [[Double]]) -> [[Double]] {
    guard let image = f.outputImage else { fatalError("No full-resolution RAW image.") }
    let bounds = image.extent
    let r = run.radius
    let side = 2*r + 1
    let xs = points.map { Int($0[0]*bounds.width) }
    let ys = points.map { Int(bounds.height) - 1 - Int($0[1]*bounds.height) }
    let left = xs.min()! - r, bottom = ys.min()! - r
    let width = xs.max()! - left + r + 1, height = ys.max()! - bottom + r + 1
    let region = CGRect(x: left, y: bottom, width: width, height: height)
    precondition(bounds.contains(region))
    // One native-resolution read of the rectangle containing the chart.
    var data = [Float](repeating: 0, count: width*height*4)
    context.render(image, toBitmap: &data, rowBytes: width*4*MemoryLayout<Float>.size,
                   bounds: region, format: .RGBAf, colorSpace: space)
    return points.indices.map { n in
        var rgb = [Double](repeating: 0, count: 3)
        // Core Image takes bottom-up bounds, the bitmap starts at the top.
        let row = height - 1 - (ys[n] - bottom)
        for j in 0..<side {
            let start = ((row - r + j)*width + xs[n] - left - r)*4
            for i in 0..<side {
                for c in 0..<3 { rgb[c] += Double(data[start + i*4 + c]) }
            }
        }
        return rgb.map { $0 / Double(side*side) }
    }
}

func measure(_ job: Job) -> Reading {
    let f = filter(job.path)
    let center = job.points[gray]
    let size = f.nativeSize
    f.neutralLocation = CGPoint(x: center[0]*size.width, y: (1 - center[1])*size.height)
    var rgb = patches(f, job.points)
    if let path = job.flat {
        let field = filter(path)
        precondition(field.nativeSize == size)
        field.neutralChromaticity = f.neutralChromaticity
        let levels = patches(field, job.points)
        for i in rgb.indices {
            let gain = levels[gray][1] / levels[i][1]
            rgb[i] = rgb[i].map { $0*gain }
        }
    }
    return Reading(decoder: f.decoderVersion.rawValue, width: Int(size.width), height: Int(size.height),
                   kelvin: f.neutralTemperature, tint: f.neutralTint, samples: rgb)
}

var results = [String: Reading]()
for job in run.jobs {
    results[job.id] = autoreleasepool { measure(job) }
}
FileHandle.standardOutput.write(try JSONEncoder().encode(results))
