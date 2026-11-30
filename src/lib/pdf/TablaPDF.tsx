import type { ReactNode } from "react";
import { StyleSheet, Text, View, type Styles } from "@react-pdf/renderer";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA, textoSobre } from "./membrete";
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
  /** Estilo extra de la celda (p. ej. resaltar con significado). */
  estilo?: (fila: F, indice: number) => EstiloPDF | undefined;
}

/** Grupo de filas con un renglón de título a todo lo ancho (secciones dentro de la tabla). */
export interface GrupoPDF<F> {
  titulo: string;
  filas: F[];
  /** Estilo del texto del título (color, peso). */
  estiloTitulo?: EstiloPDF;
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
   * "oscuro": banda del color con texto claro (bitácora institucional).
   */
  encabezado?: "relleno" | "regla" | "oscuro";
  /** Color de las reglas finas entre filas. */
  colorLinea?: string;
  /**
   * Rejilla completa: cada celda encerrada por líneas finas verticales y
   * horizontales, como una hoja de cálculo impresa. Ayuda a seguir filas y
   * columnas en tablas densas.
   */
  rejilla?: { color: string; grosor: number };
  /** Centrar verticalmente el contenido de cada celda en la fila. */
  centrarVertical?: boolean;
  /** Secciones dentro de la tabla; si se da, sustituye a `filas`. */
  grupos?: GrupoPDF<F>[];
  /** Fondo del renglón de título de grupo. */
  fondoGrupo?: string;
}

const e = StyleSheet.create({
  encabezado: { flexDirection: "row", borderBottomWidth: 1 },
  grupo: { flexDirection: "row" },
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
  rejilla,
  centrarVertical = false,
  grupos,
  fondoGrupo = "#EDEDED",
}: TablaPDFProps<F>) {
  const regla = encabezado === "regla";
  const oscuro = encabezado === "oscuro";
  const principal = colorSeguro(color);
  const franja = aclarar(principal, 0.95);
  const celda: EstiloPDF = {
    paddingVertical: relleno.vertical,
    paddingHorizontal: relleno.horizontal,
  };
  const lineaVertical = (i: number): EstiloPDF =>
    rejilla
      ? {
          borderRightWidth: rejilla.grosor,
          borderRightColor: rejilla.color,
          ...(i === 0 ? { borderLeftWidth: rejilla.grosor, borderLeftColor: rejilla.color } : {}),
        }
      : {};
  const lineaFila: EstiloPDF = rejilla
    ? { borderBottomColor: rejilla.color, borderBottomWidth: rejilla.grosor }
    : { borderBottomColor: colorLinea, borderBottomWidth: regla ? 0.3 : 0.5 };
  const textoEncabezado = oscuro ? textoSobre(principal) : principal;
  const secciones: GrupoPDF<F>[] = grupos ?? [{ titulo: "", filas }];
  const total = secciones.reduce((n, g) => n + g.filas.length, 0);
  let indice = -1;

  return (
    <View>
      <View
        fixed
        style={[
          e.encabezado,
          regla
            ? { borderTopWidth: 0.8, borderTopColor: principal, borderBottomColor: principal }
            : oscuro
              ? {
                  backgroundColor: principal,
                  borderBottomColor: principal,
                  borderBottomWidth: rejilla?.grosor ?? 0.5,
                }
              : { backgroundColor: aclarar(principal, 0.88), borderBottomColor: principal },
        ]}
      >
        {columnas.map((c, i) => (
          <View
            key={i}
            style={[
              celda,
              { paddingVertical: relleno.vertical + 0.4, justifyContent: "center" },
              estiloAncho(c.ancho),
              rejilla
                ? {
                    borderRightWidth: rejilla.grosor,
                    borderRightColor: oscuro ? aclarar(principal, 0.35) : rejilla.color,
                  }
                : {},
              rejilla && i === 0
                ? {
                    borderLeftWidth: rejilla.grosor,
                    borderLeftColor: oscuro ? principal : rejilla.color,
                  }
                : {},
            ]}
          >
            <Text
              style={[
                e.tituloColumna,
                {
                  fontSize: tamanoEncabezado,
                  color: textoEncabezado,
                  textAlign: c.alinear ?? "left",
                },
              ]}
            >
              {c.titulo}
            </Text>
          </View>
        ))}
      </View>
      {total === 0 && !grupos ? (
        <Text style={[e.vacia, { fontSize: tamanoEncabezado + 0.5 }]}>{vacia}</Text>
      ) : null}
      {secciones.map((g, gi) => {
        const tituloGrupo = g.titulo ? (
          <View
            style={[
              e.grupo,
              {
                backgroundColor: fondoGrupo,
                paddingVertical: relleno.vertical,
                paddingHorizontal: relleno.horizontal,
              },
              lineaFila,
              rejilla
                ? {
                    borderLeftWidth: rejilla.grosor,
                    borderRightWidth: rejilla.grosor,
                    borderLeftColor: rejilla.color,
                    borderRightColor: rejilla.color,
                  }
                : {},
            ]}
          >
            <Text
              style={[{ fontSize: tamanoEncabezado, fontWeight: PESO.semi }, g.estiloTitulo ?? {}]}
            >
              {g.titulo}
            </Text>
          </View>
        ) : null;
        const renglon = (fila: F) => {
          indice += 1;
          const n = indice;
          return (
            <View
              key={clave(fila, n)}
              wrap={false}
              style={[
                e.fila,
                lineaFila,
                cebra && n % 2 === 1 ? { backgroundColor: franja } : {},
                estiloFila?.(fila, n) ?? {},
              ]}
            >
              {columnas.map((c, i) => {
                const contenido = c.valor(fila, n);
                return (
                  <View
                    key={i}
                    style={[
                      celda,
                      estiloAncho(c.ancho),
                      centrarVertical ? { justifyContent: "center" } : {},
                      lineaVertical(i),
                      c.estilo?.(fila, n) ?? {},
                    ]}
                  >
                    {typeof contenido === "string" || typeof contenido === "number" ? (
                      <Text style={{ textAlign: c.alinear ?? "left" }}>{contenido}</Text>
                    ) : (
                      contenido
                    )}
                  </View>
                );
              })}
            </View>
          );
        };
        const [primera, ...demas] = g.filas;
        return (
          <View key={`g${gi}`}>
            {/* El título de grupo viaja pegado a su primera fila: nunca queda huérfano al pie. */}
            <View wrap={false}>
              {tituloGrupo}
              {primera !== undefined ? renglon(primera) : null}
            </View>
            {demas.map(renglon)}
          </View>
        );
      })}
    </View>
  );
}
