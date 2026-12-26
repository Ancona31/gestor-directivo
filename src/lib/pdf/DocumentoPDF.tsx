import type { ReactNode } from "react";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { fechaHoraEn, fechaHoraMerida } from "@/lib/dominio/fechas";
import { MARCA } from "@/lib/marca";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA, textoSobre, type Membrete } from "./membrete";
import { TINTA, TONO } from "./paleta";
import { FUENTE, PESO, prepararTipografia } from "./tipografia";

prepararTipografia();

export type TamanoHoja = "carta" | "oficio" | "a4";
export type Orientacion = "vertical" | "horizontal";

export interface DocumentoPDFProps {
  /** Título del documento: va en el encabezado y en los metadatos del PDF. */
  titulo: string;
  /** Línea secundaria bajo el título (p. ej. el corte del día). */
  subtitulo?: string;
  membrete?: Membrete;
  /** Aviso visible en cada página: "DATOS DE PRUEBA", "Estimado interno"… */
  leyenda?: string | null;
  /** Instante de generación (por omisión, ahora). Se muestra en hora de Mérida. */
  generadoEn?: Date;
  /** Zona horaria de la unidad para la hora de generación. Sin ella, la de Mérida. */
  zona?: string;
  tamano?: TamanoHoja;
  orientacion?: Orientacion;
  /** Margen de página en puntos (72 pt = 1 in). Por omisión, 36. */
  margen?: number;
  /**
   * Márgenes explícitos (sustituyen los que se derivan de `margen`): arriba, a los lados, dónde
   * termina el contenido abajo y a qué altura del borde va la base del pie. Para el censo, que usa
   * el mínimo que imprime una impresora de oficina sin recortar.
   */
  margenes?: { arriba: number; lados: number; abajo: number; pie: number };
  /** Tamaño base del texto en puntos. Por omisión, 9. */
  tamanoLetra?: number;
  /**
   * "compacta": membrete, título y `complementoEncabezado` en una sola banda
   * delgada, y pie mínimo. Para formatos densos (censo). Por omisión, "normal".
   */
  variante?: "normal" | "compacta" | "sinEncabezado";
  /** Contenido extra dentro de la banda compacta (p. ej. contadores), en cada página. */
  complementoEncabezado?: ReactNode;
  /**
   * Para impresora blanco y negro: membrete, reglas y leyenda en negro puro
   * (la leyenda invertida), sin tintes que salgan gris sucio.
   */
  monocromo?: boolean;
  /**
   * Contenido del centro del pie (en lugar de la leyenda), en cada página:
   * p. ej. la leyenda de colores del censo.
   */
  pieCentro?: ReactNode;
  /** Rótulo de la paginación: "Página X de Y" (por omisión) u "Hoja X de Y". */
  rotuloPagina?: "Página" | "Hoja";
  /** Marca de autoría discreta antes de la paginación (p. ej. marcaDePie()). */
  marca?: string;
  /** Color de la raya del pie (p. ej. el de la cabecera del censo). */
  colorPie?: string;
  children: ReactNode;
}

const TAMANOS = { carta: "LETTER", oficio: "LEGAL", a4: "A4" } as const;

/** Lado largo y corto de cada hoja en puntos (A4 = 297 × 210 mm). */
export const MEDIDAS_HOJA: Record<TamanoHoja, { largo: number; corto: number }> = {
  carta: { largo: 792, corto: 612 },
  oficio: { largo: 1008, corto: 612 },
  a4: { largo: 841.89, corto: 595.28 },
};

const e = StyleSheet.create({
  encabezado: { marginBottom: 8 },
  fila: { flexDirection: "row", alignItems: "center" },
  logo: { width: 34, height: 34, objectFit: "contain", marginRight: 9 },
  bloqueTexto: { flexGrow: 1, flexShrink: 1 },
  unidad: { fontWeight: PESO.semi, fontSize: 10.5, lineHeight: 1.2 },
  servicio: { fontSize: 8.5, color: TINTA.principal, lineHeight: 1.25 },
  responsable: { fontSize: 7.5, color: TINTA.secundaria, lineHeight: 1.25 },
  bloqueTitulo: { alignItems: "flex-end", maxWidth: "52%" },
  filaTitulo: { flexDirection: "row", alignItems: "center" },
  titulo: { fontWeight: PESO.semi, fontSize: 13, textAlign: "right", color: TINTA.principal },
  subtitulo: { fontSize: 8, color: TINTA.secundaria, marginTop: 1.5, textAlign: "right" },
  leyenda: {
    marginLeft: 7,
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 3,
    fontSize: 6.5,
    fontWeight: PESO.semi,
    color: TONO.rojo.tinta,
    backgroundColor: TONO.rojo.fondo,
  },
  raya: { flexDirection: "row", height: 1.5, marginTop: 6 },
  pie: {
    position: "absolute",
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: TINTA.lineaFuerte,
    paddingTop: 3,
    fontSize: 6.5,
    color: TINTA.secundaria,
  },
  pieCentro: { fontWeight: PESO.semi, color: TONO.rojo.tinta },
});

/** Banda compacta: una sola franja de ~22 pt con membrete, complemento y título. */
const c = StyleSheet.create({
  banda: { marginBottom: 3 },
  fila: { flexDirection: "row", alignItems: "center" },
  logo: { width: 17, height: 17, objectFit: "contain", marginRight: 5 },
  membrete: { width: "23%", paddingRight: 6, flexShrink: 0 },
  unidad: { fontWeight: PESO.semi, fontSize: 6.8, lineHeight: 1.15 },
  servicio: { fontSize: 5.3, color: TINTA.secundaria, lineHeight: 1.2 },
  complemento: { flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingHorizontal: 4 },
  bloqueTitulo: { alignItems: "flex-end", width: "27%", flexShrink: 0 },
  titulo: { fontWeight: PESO.semi, fontSize: 8.2, textAlign: "right", color: TINTA.principal },
  subtitulo: { fontSize: 5.3, color: TINTA.secundaria, marginTop: 0.5, textAlign: "right" },
  leyenda: {
    fontSize: 5,
    marginLeft: 4,
    paddingVertical: 1,
    paddingHorizontal: 3.5,
    borderRadius: 2,
  },
  raya: { height: 0.9, marginTop: 2.5 },
  pie: { fontSize: 5, paddingTop: 1.5 },
});

/**
 * Documento con membrete en cada página, pie con "Página X de Y", fecha y hora
 * de generación (Mérida) y una leyenda opcional. Carta u oficio, vertical u
 * horizontal. Todo el texto es vectorial, seleccionable y con Inter incrustada.
 */
export function DocumentoPDF({
  titulo,
  subtitulo,
  membrete = MEMBRETE_DE_FABRICA,
  leyenda,
  generadoEn = new Date(),
  zona,
  tamano = "carta",
  orientacion = "vertical",
  margen = 36,
  margenes,
  tamanoLetra = 9,
  variante = "normal",
  complementoEncabezado,
  monocromo = false,
  pieCentro,
  rotuloPagina = "Página",
  marca,
  colorPie,
  children,
}: DocumentoPDFProps) {
  // "sinEncabezado": la plantilla pone su propio membrete (solo en la 1.ª hoja) y el
  // documento solo aporta el pie; se compone con las medidas de la compacta.
  const sinEncabezado = variante === "sinEncabezado";
  const compacta = variante === "compacta" || sinEncabezado;
  const color = monocromo ? "#000000" : colorSeguro(membrete.color);
  // Leyenda invertida en monocromo: blanco sobre negro, inconfundible en fotocopia.
  const leyendaMono = monocromo ? { color: "#FFFFFF", backgroundColor: "#000000" } : {};
  const pieMono = monocromo ? { color: "#000000", borderTopColor: "#000000" } : {};
  const generadoA = zona ? fechaHoraEn(generadoEn, zona) : fechaHoraMerida(generadoEn);
  const generado = `Generado el ${generadoA} (hora de Mérida)`;

  return (
    <Document
      title={titulo}
      subject={[membrete.servicio, membrete.unidad].filter(Boolean).join(" · ")}
      author={membrete.responsable ?? undefined}
      creator={MARCA.nombre}
      producer={MARCA.nombre}
      language="es-MX"
      creationDate={generadoEn}
    >
      <Page
        size={TAMANOS[tamano]}
        orientation={orientacion === "horizontal" ? "landscape" : "portrait"}
        style={{
          fontFamily: FUENTE,
          fontSize: tamanoLetra,
          color: TINTA.principal,
          paddingTop: margenes ? margenes.arriba : compacta ? margen : margen - 6,
          paddingBottom: margenes ? margenes.abajo : compacta ? margen + 7 : margen + 10,
          paddingHorizontal: margenes ? margenes.lados : margen,
        }}
      >
        {variante === "compacta" ? (
          <View fixed style={c.banda}>
            <View style={c.fila}>
              {membrete.logo ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
                <Image src={membrete.logo} style={c.logo} />
              ) : null}
              <View style={c.membrete}>
                <Text style={[c.unidad, { color }]}>{membrete.unidad}</Text>
                <Text style={[c.servicio, monocromo ? { color: "#000000" } : {}]}>
                  {[membrete.servicio, membrete.responsable].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View style={c.complemento}>{complementoEncabezado}</View>
              <View style={c.bloqueTitulo}>
                <View style={e.filaTitulo}>
                  <Text style={c.titulo}>{titulo}</Text>
                  {leyenda ? (
                    <Text style={[e.leyenda, c.leyenda, leyendaMono]}>{leyenda}</Text>
                  ) : null}
                </View>
                {subtitulo ? (
                  <Text style={[c.subtitulo, monocromo ? { color: "#000000" } : {}]}>
                    {subtitulo}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={[c.raya, { backgroundColor: color }]} />
          </View>
        ) : null}

        {compacta ? null : (
          <View fixed style={e.encabezado}>
            <View style={e.fila}>
              {membrete.logo ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
                <Image src={membrete.logo} style={e.logo} />
              ) : null}
              <View style={e.bloqueTexto}>
                <Text style={[e.unidad, { color }]}>{membrete.unidad}</Text>
                <Text style={e.servicio}>{membrete.servicio}</Text>
                {membrete.responsable ? (
                  <Text style={[e.responsable, monocromo ? { color: "#000000" } : {}]}>
                    {membrete.responsable}
                  </Text>
                ) : null}
              </View>
              <View style={e.bloqueTitulo}>
                <View style={e.filaTitulo}>
                  <Text style={e.titulo}>{titulo}</Text>
                  {leyenda ? <Text style={[e.leyenda, leyendaMono]}>{leyenda}</Text> : null}
                </View>
                {subtitulo ? (
                  <Text style={[e.subtitulo, monocromo ? { color: "#000000" } : {}]}>
                    {subtitulo}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={e.raya}>
              <View style={{ flexGrow: 3, backgroundColor: color }} />
              <View
                style={{
                  flexGrow: 1,
                  backgroundColor: monocromo ? "#000000" : aclarar(color, 0.65),
                }}
              />
            </View>
          </View>
        )}

        {children}

        <View
          fixed
          style={[
            e.pie,
            compacta ? c.pie : {},
            pieMono,
            colorPie ? { borderTopColor: colorPie } : {},
            margenes
              ? { left: margenes.lados, right: margenes.lados, bottom: margenes.pie }
              : { left: margen, right: margen, bottom: compacta ? margen - 8 : margen - 14 },
          ]}
        >
          <Text>{sinEncabezado ? `${titulo} · ${generado}` : generado}</Text>
          {pieCentro ? (
            <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 8 }}>
              {leyenda ? (
                <Text
                  style={[e.pieCentro, monocromo ? { color: "#000000" } : {}, { marginRight: 8 }]}
                >
                  {leyenda}
                </Text>
              ) : null}
              {pieCentro}
            </View>
          ) : leyenda ? (
            <Text style={[e.pieCentro, monocromo ? { color: "#000000" } : {}]}>{leyenda}</Text>
          ) : null}
          <Text
            render={({ pageNumber, totalPages }) =>
              `${marca ? `${marca} · ` : ""}${rotuloPagina} ${pageNumber} de ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

/** Colores derivados del membrete, para componentes que quieran armonizar. */
export function coloresDeMembrete(membrete: Membrete = MEMBRETE_DE_FABRICA) {
  const principal = colorSeguro(membrete.color);
  return {
    principal,
    textoSobrePrincipal: textoSobre(principal),
    suave: aclarar(principal, 0.9),
    medio: aclarar(principal, 0.75),
  };
}
