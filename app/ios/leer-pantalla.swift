// Imprime el texto visible en una captura. Lo usa .github/workflows/ios.yml
// para comprobar que la app arranca y dibuja su interfaz en el simulador.
import AppKit
import Vision

guard CommandLine.arguments.count > 1,
      let image = NSImage(contentsOfFile: CommandLine.arguments[1]),
      let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fatalError("Uso: leer-pantalla captura.png")
}

let request = VNRecognizeTextRequest()
request.recognitionLanguages = ["es-ES"]
try VNImageRequestHandler(cgImage: cgImage).perform([request])
for line in request.results ?? [] {
    if let text = line.topCandidates(1).first?.string { print(text) }
}
