import { Path, Svg, View } from "@react-pdf/renderer";
import QRCode from "qrcode";

export interface CodigoQRProps {
  valor: string;
  /** Lado en puntos PDF (72 pt = 1 in). Por omisión, 72. */
  tamano?: number;
  /** Corrección de errores. M (15 %) por omisión. */
  nivel?: "L" | "M" | "Q" | "H";
  /** Zona de silencio en módulos. El estándar pide 4. */
  margen?: number;
  color?: string;
}

/**
 * Traza los módulos oscuros como un único path, uniendo los tramos
 * horizontales contiguos. Exportado para pruebas.
 */
export function trazoQR(
  valor: string,
  nivel: CodigoQRProps["nivel"] = "M",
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

/** Código QR vectorial para documentos PDF. */
export function CodigoQR({
  valor,
  tamano = 72,
  nivel = "M",
  margen = 4,
  color = "#000000",
}: CodigoQRProps) {
  const { lado, d } = trazoQR(valor, nivel);
  const total = lado + margen * 2;
  return (
    <View style={{ width: tamano, height: tamano, backgroundColor: "#FFFFFF" }}>
      <Svg width={tamano} height={tamano} viewBox={`${-margen} ${-margen} ${total} ${total}`}>
        <Path d={d} fill={color} />
      </Svg>
    </View>
  );
}
