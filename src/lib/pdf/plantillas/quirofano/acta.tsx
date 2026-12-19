import type { ReactNode } from "react";
import { Document, Page, Text, View, type Styles } from "@react-pdf/renderer";
import {
  fechaNumerica,
  momentoLargo,
  tableroPorDia,
  queCambio,
  textoSangreLargo,
  textoSemana,
  textoTurno,
  type Acta,
  type CirugiaColegiada,
} from "@/lib/dominio/quirofano/acta-colegiada";
import { mayuscula } from "@/lib/dominio/quirofano/dia";
import { paredEnZona } from "@/lib/dominio/fechas";
import { FUENTE, PESO } from "../../tipografia";
import {
  Cabecera,
  MARGEN_HZ,
  Pie,
  paletaQuirofano,
  type MembreteQuirofano,
  type Paleta,
} from "./hojas";

/*
 * Acta de la colegiada y su anexo (Q4C; especificación §6.5 y §5.1; maqueta quirofano-colegiada.html,
 * `vActa`). La misma familia que el censo impreso y las hojas de Quirófano: cabecera con el logo y
 * la identidad de la unidad, rótulos y encabezados verdes, grupos verde claro, rejilla gris y pie
 * «Argus · Hoja i de n». Carta horizontal (el tablero lleva siete columnas). El contenido es el
 * CONGELADO al cerrar (o al generar el anexo): se imprime tal cual, y se firma a mano.
 */

type Estilo = Styles[string];
const REJ = 0.35;
const t = (x: Estilo): Estilo => ({ fontFamily: FUENTE, lineHeight: 1.25, ...x });

export function Seccion({ p, children }: { p: Paleta; children: ReactNode }) {
  return (
    <Text
      minPresenceAhead={40}
      style={t({
        fontSize: 8.4,
        fontWeight: PESO.semi,
        color: p.inst,
        marginTop: 8,
        marginBottom: 3,
      })}
    >
      {children}
    </Text>
  );
}

export interface Columna {
  titulo: string;
  ancho: number;
}

export function Tabla({
  p,
  columnas,
  filas,
  vacio,
}: {
  p: Paleta;
  columnas: Columna[];
  filas: ReactNode[][];
  vacio: string;
}) {
  const celda = (ancho: number, extra?: Estilo): Estilo => ({
    flexGrow: ancho,
    flexBasis: 0,
    borderRightWidth: REJ,
    borderColor: p.rejilla,
    paddingVertical: 2,
    paddingHorizontal: 3,
    ...extra,
  });
  return (
    <View style={{ borderLeftWidth: REJ, borderTopWidth: REJ, borderColor: p.rejilla }}>
      <View
        fixed
        style={{
          flexDirection: "row",
          backgroundColor: p.inst,
          borderBottomWidth: REJ,
          borderColor: p.rejilla,
        }}
      >
        {columnas.map((c) => (
          <View key={c.titulo} style={celda(c.ancho)}>
            <Text style={t({ fontSize: 6, fontWeight: PESO.semi, color: "#FFFFFF" })}>
              {c.titulo}
            </Text>
          </View>
        ))}
      </View>
      {filas.length ? (
        filas.map((f, i) => (
          <View
            key={i}
            wrap={false}
            style={{ flexDirection: "row", borderBottomWidth: REJ, borderColor: p.rejilla }}
          >
            {f.map((v, j) => (
              <View key={j} style={celda(columnas[j].ancho)}>
                {typeof v === "string" ? <Text style={t({ fontSize: 6.8 })}>{v}</Text> : v}
              </View>
            ))}
          </View>
        ))
      ) : (
        <View
          style={{
            borderBottomWidth: REJ,
            borderRightWidth: REJ,
            borderColor: p.rejilla,
            padding: 3,
          }}
        >
          <Text style={t({ fontSize: 6.8, color: p.sec })}>{vacio}</Text>
        </View>
      )}
    </View>
  );
}

export function Lineas({ partes }: { partes: (string | null | false)[] }) {
  const l = partes.filter(Boolean) as string[];
  return (
    <View>
      {l.map((x, i) => (
        <Text
          key={i}
          style={t({ fontSize: i === 0 ? 6.8 : 6, fontWeight: i === 0 ? PESO.semi : PESO.regular })}
        >
          {x}
        </Text>
      ))}
    </View>
  );
}

function filaCirugia(c: CirugiaColegiada): ReactNode[] {
  return [
    `${c.horaInicio}–${c.horaFin}`,
    <Lineas
      key="p"
      partes={[
        c.paciente,
        c.nss ? `NSS ${c.nss}${c.agregado ? ` · ${c.agregado}` : ""}` : null,
        c.edad != null ? `${c.edad} años` : null,
        c.cama ? `Hospitalizado, cama ${c.cama}` : null,
      ]}
    />,
    <Lineas
      key="d"
      partes={[c.diagnostico || "—", c.diagnosticoCie10 ? `CIE-10 ${c.diagnosticoCie10}` : null]}
    />,
    <Lineas
      key="o"
      partes={[
        c.procedimiento || "—",
        c.procedimientoCie9 ? `CIE-9 ${c.procedimientoCie9}` : null,
        c.sangre ? `Sangre: ${textoSangreLargo(c.sangre)}` : null,
      ]}
    />,
    c.cirujano || "—",
    c.servicio.abreviatura,
  ];
}

export function Firmas({
  p,
  nombres,
}: {
  p: Paleta;
  nombres: { nombre: string; cargo: string | null }[];
}) {
  const lista = nombres.length
    ? nombres
    : Array.from({ length: 12 }, () => ({ nombre: "", cargo: null }));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
      {lista.map((n, i) => (
        <View key={i} wrap={false} style={{ width: "33.3%", paddingRight: 14, paddingTop: 26 }}>
          <View style={{ borderTopWidth: 0.6, borderColor: p.tinta, paddingTop: 2 }}>
            <Text style={t({ fontSize: 6.8, fontWeight: PESO.semi })}>
              {n.nombre || "Nombre y firma"}
            </Text>
            {n.cargo ? <Text style={t({ fontSize: 6, color: p.sec })}>{n.cargo}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const RESULTADO: Record<string, string> = {
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
  pendiente: "Sin revisar",
};

export function PlantillaActaColegiada({
  acta,
  membrete,
}: {
  acta: Acta;
  membrete: MembreteQuirofano;
}) {
  const p = paletaQuirofano(membrete.color);
  const e = acta.encabezado;
  const zona = e.zona ?? membrete.zona;
  const generada = paredEnZona(new Date(acta.generadaEn), zona);
  const semana = `${fechaNumerica(e.desde).slice(0, 5)}–${fechaNumerica(e.hasta)}`;
  const esAnexo = acta.tipo === "anexo";
  const documento = esAnexo
    ? `Anexo al acta núm. ${acta.actaNumero ?? ""} · Cambios posteriores al cierre`
    : "Acta de la sesión colegiada de programación quirúrgica";
  const campos: [string, string][] = [
    [esAnexo ? "Anexo núm." : "Acta núm.", acta.numero],
    ["Semana", semana],
    [
      "Junta",
      e.juntaEn ? paredEnZona(new Date(e.juntaEn), zona).slice(0, 16).replace("T", " ") : "",
    ],
    [
      esAnexo ? "Generado" : "Cerrada",
      `${fechaNumerica(generada.slice(0, 10))} ${generada.slice(11, 16)}`,
    ],
  ];
  const moderador = [e.moderador.nombre, e.moderador.cargo, e.moderador.servicio]
    .filter(Boolean)
    .join(", ");
  return (
    <Document
      title={`${esAnexo ? "Anexo al acta" : "Acta de la colegiada"} ${acta.numero}`}
      subject={e.unidad}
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
          <Cabecera m={membrete} p={p} documento={documento} campos={campos} vertical={false} />
        </View>
        <View style={{ marginBottom: 2 }}>
          <Text style={t({ fontSize: 7.2 })}>
            <Text style={{ fontWeight: PESO.semi }}>Junta: </Text>
            {e.juntaEn ? mayuscula(momentoLargo(e.juntaEn, zona)) : "—"}
            <Text style={{ fontWeight: PESO.semi }}>{"   ·   Semana que cubre: "}</Text>
            {mayuscula(textoSemana(e.desde, e.hasta))}
          </Text>
          <Text style={t({ fontSize: 7.2 })}>
            <Text style={{ fontWeight: PESO.semi }}>{esAnexo ? "Generó: " : "Moderador: "}</Text>
            {esAnexo
              ? [acta.generadoPor?.nombre, acta.generadoPor?.cargo].filter(Boolean).join(", ") ||
                "—"
              : moderador || "—"}
            {!esAnexo && acta.tablero ? (
              <>
                <Text style={{ fontWeight: PESO.semi }}>{"   ·   Cirugías: "}</Text>
                {`${acta.tablero.cirugias.length} en el tablero · ${new Set(acta.tablero.cirugias.map((c) => c.servicio.abreviatura)).size} servicios`}
              </>
            ) : null}
          </Text>
        </View>

        {esAnexo ? (
          <>
            <Seccion p={p}>{`1. Cambios aplicados (${acta.cambios.length})`}</Seccion>
            <Tabla
              p={p}
              vacio="Sin cambios."
              columnas={[
                { titulo: "Cuándo", ancho: 1.3 },
                { titulo: "Cirugía", ancho: 2.2 },
                { titulo: "Cambio", ancho: 3.2 },
                { titulo: "Motivo", ancho: 2 },
                { titulo: "Lo hizo", ancho: 1.6 },
              ]}
              filas={acta.cambios.map((k) => [
                (() => {
                  const w = paredEnZona(new Date(k.en), zona);
                  return `${fechaNumerica(w.slice(0, 10))} ${w.slice(11, 16)}`;
                })(),
                <Lineas key="c" partes={[k.paciente, k.servicio]} />,
                mayuscula(queCambio(k)),
                k.motivo ?? "—",
                k.solicito ? (
                  <Lineas
                    key="q"
                    partes={[`Pidió: ${k.solicito}`, k.por ? `Aprobó: ${k.por}` : null]}
                  />
                ) : (
                  (k.por ?? "—")
                ),
              ])}
            />
            <Seccion p={p}>2. Firmas</Seccion>
            <Firmas
              p={p}
              nombres={[
                {
                  nombre: acta.generadoPor?.nombre ?? "",
                  cargo: acta.generadoPor?.cargo ?? "Moderador",
                },
                { nombre: "Recibe: Jefatura de Quirófano", cargo: "Nombre y firma" },
              ]}
            />
          </>
        ) : (
          <>
            <Seccion p={p}>{`1. Asistentes (${acta.junta?.asistentes.length ?? 0})`}</Seccion>
            <Tabla
              p={p}
              vacio="La asistencia no se registró en la app: cada presente firma abajo con su nombre y cargo."
              columnas={[
                { titulo: "Nombre", ancho: 3 },
                { titulo: "Cargo", ancho: 3 },
                { titulo: "Servicio", ancho: 2 },
              ]}
              filas={(acta.junta?.asistentes ?? []).map((a) => [
                a.nombre,
                a.cargo ?? "—",
                a.servicio ?? "—",
              ])}
            />
            <Seccion p={p}>2. Revisión de compromisos de la sesión pasada</Seccion>
            <Tabla
              p={p}
              vacio="Sin compromisos de la sesión pasada."
              columnas={[
                { titulo: "Compromiso", ancho: 3 },
                { titulo: "Responsable", ancho: 2 },
                { titulo: "Fecha y cirugía", ancho: 2.4 },
                { titulo: "Resultado", ancho: 1.2 },
              ]}
              filas={(acta.junta?.revision ?? []).map((r) => [
                r.texto,
                r.responsable,
                [r.paraFecha ? fechaNumerica(r.paraFecha) : null, r.cirugia]
                  .filter(Boolean)
                  .join(" · ") || "General",
                RESULTADO[r.resultado] ?? r.resultado,
              ])}
            />
            <Seccion p={p}>3. Tablero de la semana</Seccion>
            {acta.tablero
              ? tableroPorDia(acta.tablero).map((d) => {
                  const salas = new Map(acta.tablero!.salas.map((s) => [s.id, s.nombre]));
                  return (
                    <View key={d.fecha} style={{ marginBottom: 4 }}>
                      <Text
                        minPresenceAhead={30}
                        style={t({
                          fontSize: 7.2,
                          fontWeight: PESO.semi,
                          backgroundColor: p.clara,
                          color: p.inst,
                          paddingVertical: 2,
                          paddingHorizontal: 4,
                        })}
                      >
                        {`${d.titulo} · ${d.total ? `${d.total} cirugía${d.total === 1 ? "" : "s"}` : "sin cirugías"}`}
                      </Text>
                      {d.total ? (
                        <Tabla
                          p={p}
                          vacio=""
                          columnas={[
                            { titulo: "Sala y turno", ancho: 1.3 },
                            { titulo: "Hora", ancho: 0.8 },
                            { titulo: "Paciente", ancho: 2.2 },
                            { titulo: "Diagnóstico", ancho: 2.2 },
                            { titulo: "Operación", ancho: 2.4 },
                            { titulo: "Cirujano", ancho: 1.5 },
                            { titulo: "Serv.", ancho: 0.6 },
                          ]}
                          filas={d.salas.flatMap((s) =>
                            s.turnos.flatMap((tu) =>
                              tu.cirugias.map((c) => [
                                `${salas.get(c.salaId) ?? s.sala.nombre} · ${textoTurno(tu.turno)}`,
                                ...filaCirugia(c),
                              ]),
                            ),
                          )}
                        />
                      ) : null}
                    </View>
                  );
                })
              : null}
            <Seccion p={p}>4. Compromisos de esta junta</Seccion>
            <Tabla
              p={p}
              vacio="Sin compromisos."
              columnas={[
                { titulo: "Responsable", ancho: 2 },
                { titulo: "Compromiso", ancho: 3 },
                { titulo: "Fecha", ancho: 1 },
                { titulo: "Cirugía", ancho: 2 },
              ]}
              filas={(acta.junta?.compromisos ?? []).map((c) => [
                [c.responsable, c.servicio].filter(Boolean).join(" · "),
                c.texto,
                c.paraFecha ? fechaNumerica(c.paraFecha) : "—",
                c.cirugia ?? "General",
              ])}
            />
            <Seccion p={p}>5. Suspendidas de la semana pasada</Seccion>
            <Tabla
              p={p}
              vacio="Sin suspendidas registradas."
              columnas={[
                { titulo: "Suspendida", ancho: 3 },
                { titulo: "Causa", ancho: 2 },
                { titulo: "Qué pasó", ancho: 2 },
              ]}
              filas={(acta.junta?.suspendidas ?? []).map((s) => [
                `${s.paciente}${s.operacion ? `, ${s.operacion}` : ""}${s.servicio ? ` (${s.servicio})` : ""}${s.aMano ? " · anotada a mano" : ""}`,
                s.causa ?? "—",
                s.quePaso ?? "—",
              ])}
            />
            <Seccion p={p}>6. Firmas de los presentes</Seccion>
            <Firmas
              p={p}
              nombres={(acta.junta?.asistentes ?? []).map((a) => ({
                nombre: a.nombre,
                cargo: a.cargo,
              }))}
            />
          </>
        )}
        <Pie
          m={membrete}
          p={p}
          margen={MARGEN_HZ}
          texto={
            esAnexo
              ? "Cada cambio quedó marcado «cambio posterior» en el tablero. Se imprime y se firma a mano junto con el acta."
              : "Documento generado al cerrar la colegiada, para imprimir y firmar a mano. La app guarda este archivo tal como se generó."
          }
        />
      </Page>
    </Document>
  );
}
