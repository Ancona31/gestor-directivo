import { Document, Page, Text, View } from "@react-pdf/renderer";
import {
  diasOficial,
  momentoCorto,
  pacienteOficial,
  procedimientoOficial,
  semanaCorta,
  tiempoDeSala,
  turnoOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import type { OficialMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { FUENTE, PESO } from "../../tipografia";
import { Lineas, Seccion, Tabla } from "./acta";
import { Cabecera, MARGEN_HZ, Pie, paletaQuirofano, type MembreteQuirofano } from "./hojas";

/*
 * Programación quirúrgica oficial de la semana (mesa de la colegiada, mesa-decisiones §13; maqueta
 * «Programación oficial»). Misma familia que el acta y las hojas de Quirófano: cabecera con la
 * identidad de la unidad, un bloque por día y una fila por cirugía: sala, turno, horario (minuto
 * 59), tiempo de sala, servicio (siglas), paciente (nombre y NSS), código + complemento (nunca el
 * nombre del catálogo) y cirujano. Solo lo confirmado y lo extemporáneo autorizado (lo decide la
 * base). Carta horizontal. Lo imprime un moderador.
 */

const COLUMNAS = [
  { titulo: "Sala", ancho: 1 },
  { titulo: "Turno", ancho: 0.75 },
  { titulo: "Horario", ancho: 1.15 },
  { titulo: "T. de sala", ancho: 0.8 },
  { titulo: "Serv.", ancho: 0.6 },
  { titulo: "Paciente", ancho: 2.5 },
  { titulo: "Procedimiento", ancho: 3 },
  { titulo: "Cirujano", ancho: 1.8 },
];

export function PlantillaProgramacionOficial({
  oficial,
  membrete,
  impresa,
}: {
  oficial: OficialMesa;
  membrete: MembreteQuirofano;
  /** La impresión que se registró (o la misma de antes si no hubo cambios). */
  impresa: { en: string; por: string | null; nueva: boolean };
}) {
  const p = paletaQuirofano(membrete.color);
  const zona = oficial.zona ?? membrete.zona;
  const dias = diasOficial(oficial);
  const campos: [string, string][] = [
    ["Semana", semanaCorta(oficial.semana)],
    ["Cirugías", String(oficial.filas.length)],
    [impresa.nueva ? "Impresa" : "Reimpresa", momentoCorto(impresa.en, zona)],
  ];
  return (
    <Document
      title={`Programación oficial · semana ${semanaCorta(oficial.semana)}`}
      subject={oficial.hospital}
      creator="Argus"
      producer="Argus"
      language="es-MX"
    >
      <Page
        size="LETTER"
        orientation="landscape"
        style={{
          fontFamily: FUENTE,
          color: p.tinta,
          backgroundColor: "#FFFFFF",
          paddingTop: MARGEN_HZ.arriba,
          paddingBottom: MARGEN_HZ.abajo,
          paddingHorizontal: MARGEN_HZ.lados,
        }}
      >
        <View fixed>
          <Cabecera
            m={membrete}
            p={p}
            documento="Programación quirúrgica oficial"
            campos={campos}
            vertical={false}
          />
        </View>
        <Text style={{ fontFamily: FUENTE, fontSize: 7.2, lineHeight: 1.25, marginBottom: 2 }}>
          <Text style={{ fontWeight: PESO.semi }}>Imprimió: </Text>
          {impresa.por ?? "—"}
          <Text style={{ fontWeight: PESO.semi }}>{"   ·   Contiene: "}</Text>
          lo confirmado en la junta y lo extemporáneo autorizado
        </Text>
        {dias.length ? (
          dias.map((d) => (
            <View key={d.fecha}>
              <Seccion
                p={p}
              >{`${d.titulo} · ${d.filas.length} ${d.filas.length === 1 ? "cirugía" : "cirugías"}`}</Seccion>
              <Tabla
                p={p}
                vacio=""
                columnas={COLUMNAS}
                filas={d.filas.map((f) => [
                  f.sala,
                  turnoOficial(f),
                  f.horario,
                  tiempoDeSala(f.duracionMin),
                  f.servicio,
                  <Lineas key="p" partes={[f.paciente ?? "—", f.nss ? `NSS ${f.nss}` : null]} />,
                  procedimientoOficial(f),
                  f.cirujano ?? "—",
                ])}
              />
            </View>
          ))
        ) : (
          <>
            <Seccion p={p}>Semana</Seccion>
            <Tabla
              p={p}
              vacio="Sin cirugías confirmadas esta semana."
              columnas={COLUMNAS}
              filas={[]}
            />
          </>
        )}
        <Pie
          m={membrete}
          p={p}
          margen={MARGEN_HZ}
          texto="T. de sala: entrada del paciente, anestesia, cirugía, salida y aseo. La siguiente cirugía inicia al minuto siguiente (minuto 59)."
        />
      </Page>
    </Document>
  );
}

/** Texto de un renglón (para pruebas y accesibilidad). */
export const renglonOficial = (f: OficialMesa["filas"][number]) =>
  [
    f.sala,
    turnoOficial(f),
    f.horario,
    f.servicio,
    pacienteOficial(f),
    procedimientoOficial(f),
  ].join(" · ");
