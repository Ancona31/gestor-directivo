import type { ReactNode } from "react";
import { StyleSheet, Text, View, type Styles } from "@react-pdf/renderer";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA } from "./membrete";
import { TINTA } from "./paleta";
import { PESO } from "./tipografia";

export type EstiloPDF = Styles[string];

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
  /** Franjas alternas (por omisión, no: separadores finos). */
  cebra?: boolean;
  /** Clave estable por fila. Por omisión, el índice. */
  clave?: (fila: F, indice: number) => string | number;
  /** Estilo extra por fila (resaltes). */
  estiloFila?: (fila: F, indice: number) => EstiloPDF | undefined;
  /** Relleno de celda en puntos. Por omisión, 3 vertical y 4 horizontal. */
  relleno?: { vertical: number; horizontal: number };
  /** Texto cuando no hay filas. */
  vacia?: string;
  /** Tamaño de letra del encabezado de columnas. Por omisión, 6.8. */
  tamanoEncabezado?: number;
  /**
   * "relleno": fondo tintado del color (pantalla e impresión a color).
   * "regla": sin fondo, negritas entre reglas negras; para blanco y negro.
   */
  encabezado?: "relleno" | "regla";
  /** Color de las reglas finas entre filas. */
  colorLinea?: string;
}

const e = StyleSheet.create({
  encabezado: { flexDirection: "row", borderBottomWidth: 1 },
  tituloColumna: { fontWeight: PESO.semi, fontSize: 6.8, lineHeight: 1.2 },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: TINTA.linea },
  vacia: { padding: 8, textAlign: "center", color: TINTA.terciaria },
});

function estiloAncho(ancho: ColumnaPDF<unknown>["ancho"]): EstiloPDF {
  if (typeof ancho === "string") return { width: ancho, flexGrow: 0, flexShrink: 0 };
  return { flexGrow: ancho ?? 1, flexBasis: 0, flexShrink: 1 };
}

/**
 * Tabla que pagina sola: el encabezado se repite al inicio de cada página
 * (fixed como primer hijo de la tabla) y ninguna fila se parte entre páginas.
 * Sin rejilla: separadores horizontales finos y encabezado tintado.
 */
export function TablaPDF<F>({
  columnas,
  filas,
  color = MEMBRETE_DE_FABRICA.color,
  cebra = false,
  clave = (_f, i) => i,
  estiloFila,
  relleno = { vertical: 3, horizontal: 4 },
  vacia = "Sin registros.",
  tamanoEncabezado = 6.8,
  encabezado = "relleno",
  colorLinea = TINTA.linea,
}: TablaPDFProps<F>) {
  const regla = encabezado === "regla";
  const principal = colorSeguro(color);
  const franja = aclarar(principal, 0.95);
  const celda: EstiloPDF = { paddingVertical: relleno.vertical, paddingHorizontal: relleno.horizontal };

  return (
    <View>
      <View
        fixed
        style={[
          e.encabezado,
          regla
            ? { borderTopWidth: 0.8, borderTopColor: principal, borderBottomColor: principal }
            : { backgroundColor: aclarar(principal, 0.88), borderBottomColor: principal },
        ]}
      >
        {columnas.map((c, i) => (
          <View key={i} style={[celda, { paddingVertical: relleno.vertical + 0.4 }, estiloAncho(c.ancho)]}>
            <Text style={[e.tituloColumna, { fontSize: tamanoEncabezado, color: principal, textAlign: c.alinear ?? "left" }]}>
              {c.titulo}
            </Text>
          </View>
        ))}
      </View>
      {filas.length === 0 ? <Text style={[e.vacia, { fontSize: tamanoEncabezado + 0.5 }]}>{vacia}</Text> : null}
      {filas.map((fila, n) => (
        <View
          key={clave(fila, n)}
          wrap={false}
          style={[
            e.fila,
            { borderBottomColor: colorLinea, borderBottomWidth: regla ? 0.3 : 0.5 },
            cebra && n % 2 === 1 ? { backgroundColor: franja } : {},
            estiloFila?.(fila, n) ?? {},
          ]}
        >
          {columnas.map((c, i) => {
            const contenido = c.valor(fila, n);
            return (
              <View key={i} style={[celda, estiloAncho(c.ancho)]}>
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
