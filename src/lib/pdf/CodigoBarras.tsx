import { Path, Svg, Text, View } from "@react-pdf/renderer";
import bwipjs from "bwip-js/generic";

export interface CodigoBarrasProps {
  /** Texto a codificar: ASCII imprimible (sin acentos ni ñ). */
  valor: string;
  /** Alto de las barras en puntos. Por omisión, 36. */
  alto?: number;
  /** Ancho del módulo más delgado en puntos. Por omisión, 1. */
  modulo?: number;
  /** Ancho máximo en puntos (con zona de silencio): si no cabe, adelgaza el módulo. */
  anchoMaximo?: number;
  /** Mostrar el texto legible debajo (seleccionable). Por omisión, sí. */
  mostrarTexto?: boolean;
}

const ZONA_SILENCIO = 10; // módulos a cada lado, mínimo del estándar

/**
 * Barras de Code 128 (con su dígito de control) calculadas por bwip-js (entrada genérica: sin
 * dependencias de Node, sirve en servidor y navegador).
 * Devuelve el path en unidades de módulo y el ancho total sin zona de
 * silencio. Exportado para pruebas.
 */
export function trazoCode128(valor: string): { modulos: number; d: string } {
  // Code 128 admite Latin-1 con FNC4, pero muchos lectores baratos no; se
  // limita a ASCII imprimible para que el folio se lea igual en cualquier lector.
  if (!/^[\x20-\x7E]+$/.test(valor)) {
    throw new Error("El código de barras solo admite ASCII imprimible (sin acentos ni ñ).");
  }
  const [simbolo] = bwipjs.raw("code128", valor, {});
  if (!simbolo || !("sbs" in simbolo)) throw new Error("bwip-js no devolvió barras para Code 128.");
  let x = 0;
  let d = "";
  simbolo.sbs.forEach((ancho, i) => {
    if (i % 2 === 0) d += `M${x} 0h${ancho}v1h${-ancho}z`; // pares: barra; impares: espacio
    x += ancho;
  });
  return { modulos: x, d };
}

/** Código de barras Code 128 vectorial para documentos PDF. */
export function CodigoBarras({
  valor,
  alto = 36,
  modulo = 1,
  anchoMaximo,
  mostrarTexto = true,
}: CodigoBarrasProps) {
  const { modulos, d } = trazoCode128(valor);
  const total = modulos + ZONA_SILENCIO * 2;
  const ancho = total * (anchoMaximo ? Math.min(modulo, anchoMaximo / total) : modulo);
  return (
    <View style={{ width: ancho, alignItems: "center", backgroundColor: "#FFFFFF" }}>
      <Svg
        width={ancho}
        height={alto}
        viewBox={`${-ZONA_SILENCIO} 0 ${total} 1`}
        preserveAspectRatio="none"
      >
        <Path d={d} fill="#000000" />
      </Svg>
      {mostrarTexto ? <Text style={{ fontSize: 8, marginTop: 2 }}>{valor}</Text> : null}
    </View>
  );
}
