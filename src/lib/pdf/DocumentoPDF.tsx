import type { ReactNode } from "react";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA, textoSobre, type Membrete } from "./membrete";
import { TINTA, TONO } from "./paleta";
import { FUENTE, PESO, prepararTipografia } from "./tipografia";

prepararTipografia();

export type TamanoHoja = "carta" | "oficio";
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
  tamano?: TamanoHoja;
  orientacion?: Orientacion;
  /** Margen de página en puntos (72 pt = 1 in). Por omisión, 36. */
  margen?: number;
  /** Tamaño base del texto en puntos. Por omisión, 9. */
  tamanoLetra?: number;
  children: ReactNode;
}

const TAMANOS = { carta: "LETTER", oficio: "LEGAL" } as const;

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
  tamano = "carta",
  orientacion = "vertical",
  margen = 36,
  tamanoLetra = 9,
  children,
}: DocumentoPDFProps) {
  const color = colorSeguro(membrete.color);
  const generado = `Generado el ${fechaHoraMerida(generadoEn)} (hora de Mérida)`;

  return (
    <Document
      title={titulo}
      subject={[membrete.servicio, membrete.unidad].filter(Boolean).join(" · ")}
      author={membrete.responsable ?? undefined}
      creator="Gestor Directivo"
      producer="Gestor Directivo"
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
          paddingTop: margen - 6,
          paddingBottom: margen + 10,
          paddingHorizontal: margen,
        }}
      >
        <View fixed style={e.encabezado}>
          <View style={e.fila}>
            {membrete.logo ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no admite alt
              <Image src={membrete.logo} style={e.logo} />
            ) : null}
            <View style={e.bloqueTexto}>
              <Text style={[e.unidad, { color }]}>{membrete.unidad}</Text>
              <Text style={e.servicio}>{membrete.servicio}</Text>
              {membrete.responsable ? <Text style={e.responsable}>{membrete.responsable}</Text> : null}
            </View>
            <View style={e.bloqueTitulo}>
              <View style={e.filaTitulo}>
                <Text style={e.titulo}>{titulo}</Text>
                {leyenda ? <Text style={e.leyenda}>{leyenda}</Text> : null}
              </View>
              {subtitulo ? <Text style={e.subtitulo}>{subtitulo}</Text> : null}
            </View>
          </View>
          <View style={e.raya}>
            <View style={{ flexGrow: 3, backgroundColor: color }} />
            <View style={{ flexGrow: 1, backgroundColor: aclarar(color, 0.65) }} />
          </View>
        </View>

        {children}

        <View fixed style={[e.pie, { left: margen, right: margen, bottom: margen - 14 }]}>
          <Text>{generado}</Text>
          {leyenda ? <Text style={e.pieCentro}>{leyenda}</Text> : null}
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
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
