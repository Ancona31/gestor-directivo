import { Path, Svg, View } from "@react-pdf/renderer";
import { trazoQR } from "./trazo-qr";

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
