import QRCode from "qrcode";

/**
 * Traza los módulos oscuros como un único path, uniendo los tramos
 * horizontales contiguos. Sirve igual para el PDF y para una pantalla.
 */
export function trazoQR(
  valor: string,
  nivel: "L" | "M" | "Q" | "H" = "M",
): { lado: number; d: string } {
  const { modules } = QRCode.create(valor, { errorCorrectionLevel: nivel });
  const lado = modules.size;
  let d = "";
  for (let y = 0; y < lado; y++) {
    let x = 0;
    while (x < lado) {
      if (!modules.get(y, x)) {
        x++;
        continue;
      }
      const inicio = x;
      while (x < lado && modules.get(y, x)) x++;
      d += `M${inicio} ${y}h${x - inicio}v1h${inicio - x}z`;
    }
  }
  return { lado, d };
}
