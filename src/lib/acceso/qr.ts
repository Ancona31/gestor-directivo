import QRCode from "qrcode";

/**
 * Trazo SVG de un código QR (un solo path, tramos horizontales unidos), para la hoja de códigos de
 * Jefatura › Accesos. Se calcula en el navegador al pintar la hoja: el código de cada persona solo
 * vive en memoria mientras la hoja está abierta (nunca en la URL ni en el almacenamiento local).
 */
export function trazoQr(valor: string): { lado: number; d: string } {
  const { modules } = QRCode.create(valor, { errorCorrectionLevel: "M" });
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
