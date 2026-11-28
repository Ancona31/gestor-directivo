import type { ReactNode } from "react";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { aclarar, colorSeguro, MEMBRETE_DE_FABRICA, textoSobre, type Membrete } from "./membrete";
import { FUENTE, FUENTE_NEGRITA, prepararTipografia } from "./tipografia";

prepararTipografia();

export interface DocumentoPDFProps {
  /** Título del documento: va en el encabezado y en los metadatos del PDF. */
  titulo: string;
  /** Línea secundaria bajo el título (p. ej. el corte del día). */
  subtitulo?: string;
  membrete?: Membrete;
  /** Aviso visible en cada página: "DATOS DE PRUEBA", "Estimado interno"… */
  leyenda?: string;
  /** Instante de generación (por omisión, ahora). Se muestra en hora de Mérida. */
  generadoEn?: Date;
  orientacion?: "portrait" | "landscape";
  children: ReactNode;
}

const MARGEN = 36; // 0.5 in

const e = StyleSheet.create({
  pagina: {
    fontFamily: FUENTE,
    fontSize: 9,
    color: "#1C1C1E",
    paddingTop: MARGEN,
    paddingBottom: MARGEN + 22,
    paddingHorizontal: MARGEN,
  },
  encabezado: { marginBottom: 10 },
  fila: { flexDirection: "row", alignItems: "center" },
  logo: { width: 40, height: 40, objectFit: "contain", marginRight: 10 },
  bloqueTexto: { flexGrow: 1, flexShrink: 1 },
  unidad: { fontFamily: FUENTE_NEGRITA, fontSize: 11 },
  servicio: { fontSize: 9, marginTop: 1 },
  responsable: { fontSize: 8, color: "#48484A", marginTop: 1 },
  bloqueTitulo: { alignItems: "flex-end", maxWidth: "45%" },
  titulo: { fontFamily: FUENTE_NEGRITA, fontSize: 12, textAlign: "right" },
  subtitulo: { fontSize: 8.5, color: "#48484A", marginTop: 2, textAlign: "right" },
  raya: { height: 2, marginTop: 6 },
  // Centrado con alignItems y no con textAlign: con textAlign el texto se
  // extrae con espacios entre letras ("DATO S D E…") en pdftotext.
  bandaLeyenda: { marginTop: 4, paddingVertical: 2, alignItems: "center", backgroundColor: "#FDECEA" },
  leyenda: { fontFamily: FUENTE_NEGRITA, fontSize: 8, color: "#B3261E" },
  pie: {
    position: "absolute",
    left: MARGEN,
    right: MARGEN,
    bottom: MARGEN - 8,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#C7C7CC",
    paddingTop: 4,
    fontSize: 7.5,
    color: "#48484A",
  },
  pieCentro: { fontFamily: FUENTE_NEGRITA, color: "#B3261E" },
});

/**
 * Documento carta con membrete en cada página, pie con "Página X de Y", fecha
 * y hora de generación (Mérida) y una leyenda opcional. Todo el texto es
 * vectorial y seleccionable.
 */
export function DocumentoPDF({
  titulo,
  subtitulo,
  membrete = MEMBRETE_DE_FABRICA,
  leyenda,
  generadoEn = new Date(),
  orientacion = "portrait",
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
      <Page size="LETTER" orientation={orientacion} style={e.pagina}>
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
              <Text style={e.titulo}>{titulo}</Text>
              {subtitulo ? <Text style={e.subtitulo}>{subtitulo}</Text> : null}
            </View>
          </View>
          <View style={[e.raya, { backgroundColor: color }]} />
          {leyenda ? (
            <View style={e.bandaLeyenda}>
              <Text style={e.leyenda}>{leyenda}</Text>
            </View>
          ) : null}
        </View>

        {children}

        <View fixed style={e.pie}>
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
  return { principal, textoSobrePrincipal: textoSobre(principal), suave: aclarar(principal, 0.9) };
}
