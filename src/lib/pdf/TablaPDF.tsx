import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA, textoSobre } from "./membrete";
import { FUENTE_NEGRITA } from "./tipografia";

export interface ColumnaPDF<F> {
  /** Encabezado visible. */
  titulo: string;
  /**
   * Ancho: número = proporción relativa (como flex-grow), o porcentaje
   * ("12%") del ancho útil. Por omisión, 1.
   */
  ancho?: number | `${number}%`;
  alinear?: "left" | "center" | "right";
  /** Contenido de la celda. Texto o nodos de react-pdf. */
  valor: (fila: F, indice: number) => ReactNode;
}

export interface TablaPDFProps<F> {
  columnas: ColumnaPDF<F>[];
  filas: F[];
  /** Color del encabezado (por omisión, el del membrete de fábrica). */
  color?: string;
  /** Franjas alternas (por omisión, sí). */
  cebra?: boolean;
  /** Clave estable por fila. Por omisión, el índice. */
  clave?: (fila: F, indice: number) => string | number;
  /** Texto cuando no hay filas. */
  vacia?: string;
}

const e = StyleSheet.create({
  // Bordes por fila y no en el contenedor: al partirse entre páginas, un
  // borde del contenedor se alargaría hasta el pie.
  tabla: { borderTopWidth: 0.5, borderTopColor: "#C7C7CC" },
  fila: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#E5E5EA",
    borderLeftWidth: 0.5,
    borderRightWidth: 0.5,
    borderLeftColor: "#C7C7CC",
    borderRightColor: "#C7C7CC",
  },
  celda: { paddingVertical: 3, paddingHorizontal: 4 },
  encabezado: { fontFamily: FUENTE_NEGRITA, fontSize: 8 },
  vacia: { padding: 8, textAlign: "center", color: "#636366" },
});

function estiloAncho(ancho: ColumnaPDF<unknown>["ancho"]) {
  if (typeof ancho === "string") return { width: ancho, flexGrow: 0, flexShrink: 0 };
  return { flexGrow: ancho ?? 1, flexBasis: 0, flexShrink: 1 };
}

/**
 * Tabla que pagina sola: el encabezado se repite al inicio de cada página
 * (fixed como primer hijo de la tabla) y ninguna fila se parte entre páginas.
 */
export function TablaPDF<F>({
  columnas,
  filas,
  color = MEMBRETE_DE_FABRICA.color,
  cebra = true,
  clave = (_f, i) => i,
  vacia = "Sin registros.",
}: TablaPDFProps<F>) {
  const fondo = colorSeguro(color);
  const tinta = textoSobre(fondo);
  const franja = aclarar(fondo, 0.92);

  return (
    <View style={e.tabla}>
      <View fixed style={[e.fila, { backgroundColor: fondo }]}>
        {columnas.map((c, i) => (
          <View key={i} style={[e.celda, estiloAncho(c.ancho)]}>
            <Text style={[e.encabezado, { color: tinta, textAlign: c.alinear ?? "left" }]}>{c.titulo}</Text>
          </View>
        ))}
      </View>
      {filas.length === 0 ? (
        <View style={e.fila}>
          <Text style={[e.vacia, { flexGrow: 1 }]}>{vacia}</Text>
        </View>
      ) : null}
      {filas.map((fila, n) => (
        <View
          key={clave(fila, n)}
          wrap={false}
          style={[e.fila, cebra && n % 2 === 1 ? { backgroundColor: franja } : {}]}
        >
          {columnas.map((c, i) => {
            const contenido = c.valor(fila, n);
            return (
              <View key={i} style={[e.celda, estiloAncho(c.ancho)]}>
                {typeof contenido === "string" || typeof contenido === "number" ? (
                  <Text style={{ textAlign: c.alinear ?? "left" }}>{contenido}</Text>
                ) : (
                  contenido
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
