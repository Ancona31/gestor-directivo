import type { ReactNode } from "react";
import { Document, Page, Text, View, type Styles } from "@react-pdf/renderer";
import { fechaNumerica, momentoLargo, textoSemana } from "@/lib/dominio/quirofano/acta-colegiada";
import { mayuscula } from "@/lib/dominio/quirofano/dia";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  cirugiaDeCompromiso,
  ESTADO_COMPROMISO,
  firmantes,
  lugarActa,
  ORIGEN_ASISTENTE,
  porResponsable,
  rejillaActa,
  type GrupoCompromisos,
} from "@/lib/dominio/quirofano/mesa/acta";
import { abrevTurno, jornadaDe, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { tiempoDeSala } from "@/lib/dominio/quirofano/mesa/oficial";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ActaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { FUENTE, PESO } from "../../tipografia";
import { Firmas, Seccion, Tabla } from "./acta";
import {
  Cabecera,
  MARGEN_HZ,
  Pie,
  paletaQuirofano,
  type MembreteQuirofano,
  type Paleta,
} from "./hojas";

/*
 * Acta de la junta de la mesa de la colegiada (mesa-decisiones §14; maqueta «Acta de la junta»).
 * El contenido es el CONGELADO al cerrar (`colegiada_actas.contenido.mesa`, 1175), en este orden:
 * asistentes con cargo y cómo se registraron, revisión de compromisos pasados, cirugías por
 * servicio, la semana como quedó (bloques por día, sala y turno, solo siglas), cesiones,
 * desacuerdos, compromisos nuevos por servicio responsable, lo que quedó fuera y las firmas. Sin
 * suspendidas ni operadas. Paciente con iniciales. Carta horizontal; se firma en papel.
 */

type Estilo = Styles[string];
const REJ = 0.35;
const t = (x: Estilo): Estilo => ({ fontFamily: FUENTE, lineHeight: 1.25, ...x });

function Grupo({ p, children }: { p: Paleta; children: ReactNode }) {
  return (
    <Text
      minPresenceAhead={24}
      style={t({
        fontSize: 7,
        fontWeight: PESO.semi,
        backgroundColor: p.clara,
        color: p.inst,
        paddingVertical: 1.6,
        paddingHorizontal: 4,
        marginTop: 3,
      })}
    >
      {children}
    </Text>
  );
}

function Parrafos({ textos, vacio, p }: { textos: string[]; vacio: string; p: Paleta }) {
  if (!textos.length) return <Text style={t({ fontSize: 6.8, color: p.sec })}>{vacio}</Text>;
  return (
    <View>
      {textos.map((x, i) => (
        <Text key={i} style={t({ fontSize: 6.8 })}>{`• ${x}`}</Text>
      ))}
    </View>
  );
}

function Compromisos({
  p,
  grupos,
  conResultado,
  vacio,
}: {
  p: Paleta;
  grupos: GrupoCompromisos[];
  conResultado: boolean;
  vacio: string;
}) {
  if (!grupos.length) return <Text style={t({ fontSize: 6.8, color: p.sec })}>{vacio}</Text>;
  return (
    <View>
      {grupos.map((g) => (
        <View key={g.servicioHospitalId}>
          <Grupo p={p}>{`${g.servicio} · ${g.compromisos.length}`}</Grupo>
          <Tabla
            p={p}
            vacio=""
            columnas={[
              { titulo: "Compromiso", ancho: 3 },
              { titulo: "Cirugía", ancho: 3 },
              { titulo: "Para", ancho: 1 },
              { titulo: conResultado ? "Resultado" : "Persona", ancho: 1.6 },
            ]}
            filas={g.compromisos.map((k) => [
              k.texto,
              cirugiaDeCompromiso(k),
              k.paraFecha ? fechaNumerica(k.paraFecha) : "—",
              conResultado ? ESTADO_COMPROMISO[k.estado] : (k.responsablePersona ?? "—"),
            ])}
          />
        </View>
      ))}
    </View>
  );
}

/** La semana como quedó: salas × días; en cada celda los tres turnos con las siglas por espacio. */
function Rejilla({ p, acta }: { p: Paleta; acta: ActaMesa }) {
  const r = rejillaActa(acta);
  if (!r.salas.length)
    return <Text style={t({ fontSize: 6.8, color: p.sec })}>Sin espacios ocupados.</Text>;
  const celda = (ancho: number, extra?: Estilo): Estilo => ({
    flexGrow: ancho,
    flexBasis: 0,
    borderRightWidth: REJ,
    borderColor: p.rejilla,
    paddingVertical: 1.5,
    paddingHorizontal: 2,
    ...extra,
  });
  return (
    <View style={{ borderLeftWidth: REJ, borderTopWidth: REJ, borderColor: p.rejilla }}>
      <View
        style={{
          flexDirection: "row",
          backgroundColor: p.inst,
          borderBottomWidth: REJ,
          borderColor: p.rejilla,
        }}
      >
        <View style={celda(1.1)}>
          <Text style={t({ fontSize: 6, fontWeight: PESO.semi, color: "#FFFFFF" })}>Sala</Text>
        </View>
        {r.dias.map((d) => (
          <View key={d} style={celda(1.4)}>
            <Text style={t({ fontSize: 6, fontWeight: PESO.semi, color: "#FFFFFF" })}>
              {mayuscula(diaCorto(d))}
            </Text>
          </View>
        ))}
      </View>
      {r.salas.map((s) => (
        <View
          key={s.id}
          wrap={false}
          style={{ flexDirection: "row", borderBottomWidth: REJ, borderColor: p.rejilla }}
        >
          <View style={celda(1.1)}>
            <Text style={t({ fontSize: 6.6, fontWeight: PESO.semi })}>{s.nombre}</Text>
          </View>
          {r.dias.map((d) => (
            <View key={d} style={celda(1.4)}>
              {TURNOS.map((tu) => {
                const b = r.bloques(s.id, d, tu);
                return (
                  <View
                    key={tu}
                    style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}
                  >
                    <Text style={t({ fontSize: 5.2, color: p.sec, width: 18 })}>
                      {abrevTurno(tu, jornadaDe(d)).slice(0, 3)}
                    </Text>
                    <Text style={t({ fontSize: 5.8, flexGrow: 1, flexBasis: 0 })}>
                      {b.length
                        ? b
                            .map((x) => (x.completo ? `${x.servicio} (completo)` : x.servicio))
                            .join(" · ")
                        : "—"}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function PlantillaActaMesa({
  acta,
  numero,
  generadaEn,
  membrete,
}: {
  acta: ActaMesa;
  numero: string;
  generadaEn: string;
  membrete: MembreteQuirofano;
}) {
  const p = paletaQuirofano(membrete.color);
  const e = acta.encabezado;
  const zona = e.zona || membrete.zona;
  const cerrada = paredEnZona(new Date(e.cerradaEn || generadaEn), zona);
  const campos: [string, string][] = [
    ["Acta núm.", numero],
    ["Semana", `${fechaNumerica(e.desde).slice(0, 5)}–${fechaNumerica(e.hasta)}`],
    [
      "Junta",
      e.juntaEn ? paredEnZona(new Date(e.juntaEn), zona).slice(0, 16).replace("T", " ") : "",
    ],
    ["Cerrada", `${fechaNumerica(cerrada.slice(0, 10))} ${cerrada.slice(11, 16)}`],
  ];
  const pasados = porResponsable(acta, acta.compromisosPasados);
  const nuevos = porResponsable(acta, acta.compromisosNuevos);
  return (
    <Document
      title={`Acta de la colegiada ${numero}`}
      subject={e.hospital}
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
            documento="Acta de la junta colegiada de quirófano"
            campos={campos}
            vertical={false}
          />
        </View>
        <View style={{ marginBottom: 2 }}>
          <Text style={t({ fontSize: 7.2 })}>
            <Text style={{ fontWeight: PESO.semi }}>Junta: </Text>
            {e.juntaEn ? mayuscula(momentoLargo(e.juntaEn, zona)) : "—"}
            <Text style={{ fontWeight: PESO.semi }}>{"   ·   Semana que cubre: "}</Text>
            {mayuscula(textoSemana(e.desde, e.hasta))}
          </Text>
          <Text style={t({ fontSize: 7.2 })}>
            <Text style={{ fontWeight: PESO.semi }}>Cerró: </Text>
            {e.moderador ?? "—"}
            <Text style={{ fontWeight: PESO.semi }}>{"   ·   Con espacio: "}</Text>
            {`${acta.cirugias.reduce((s, x) => s + x.conteo, 0)} cirugías de ${acta.cirugias.length} servicios`}
          </Text>
        </View>

        <Seccion p={p}>{`1. Asistentes (${acta.asistentes.length})`}</Seccion>
        <Tabla
          p={p}
          vacio="Nadie quedó registrado en la app: cada presente firma abajo con su nombre y cargo."
          columnas={[
            { titulo: "Nombre", ancho: 3 },
            { titulo: "Cargo", ancho: 2.4 },
            { titulo: "Servicio", ancho: 2.2 },
            { titulo: "Cómo se registró", ancho: 2 },
          ]}
          filas={acta.asistentes.map((a) => [
            a.nombre,
            a.cargo ?? "—",
            a.servicio ?? "—",
            ORIGEN_ASISTENTE[a.origen],
          ])}
        />

        <Seccion p={p}>2. Revisión de compromisos de la junta pasada</Seccion>
        <Compromisos
          p={p}
          grupos={pasados}
          conResultado
          vacio="Sin compromisos de la junta pasada."
        />

        <Seccion p={p}>3. Cirugías por servicio</Seccion>
        {acta.cirugias.length ? (
          acta.cirugias.map((s) => (
            <View key={s.servicioHospitalId}>
              <Grupo p={p}>{`${s.nombre ?? s.servicio} (${s.servicio}) · ${s.conteo}`}</Grupo>
              <Tabla
                p={p}
                vacio=""
                columnas={[
                  { titulo: "Lugar", ancho: 2 },
                  { titulo: "Horario", ancho: 1.2 },
                  { titulo: "T. de sala", ancho: 0.9 },
                  { titulo: "Paciente", ancho: 0.9 },
                  { titulo: "Procedimiento", ancho: 4.2 },
                ]}
                filas={s.lista.map((c) => [
                  lugarActa(c),
                  c.horario,
                  c.duracionMin ? tiempoDeSala(c.duracionMin) : "—",
                  c.iniciales || "—",
                  [c.codigo, c.complemento].filter(Boolean).join(" ") || "—",
                ])}
              />
            </View>
          ))
        ) : (
          <Text style={t({ fontSize: 6.8, color: p.sec })}>Sin cirugías con espacio.</Text>
        )}

        <Seccion p={p}>4. La semana como quedó</Seccion>
        <Rejilla p={p} acta={acta} />

        <Seccion p={p}>5. Cesiones de lugar</Seccion>
        <Parrafos p={p} textos={acta.cesiones} vacio="Ninguna." />

        <Seccion p={p}>6. Desacuerdos</Seccion>
        <Parrafos p={p} textos={acta.desacuerdos} vacio="Ninguno." />

        <Seccion p={p}>7. Compromisos nuevos por servicio responsable</Seccion>
        <Compromisos p={p} grupos={nuevos} conResultado={false} vacio="Sin compromisos nuevos." />

        <Seccion p={p}>8. Quedaron fuera · conservan su fecha de subida</Seccion>
        {acta.fuera.length ? (
          acta.fuera.map((f) => (
            <View key={f.servicioHospitalId}>
              <Grupo p={p}>{`${f.nombre ?? f.servicio} (${f.servicio}) · ${f.conteo}`}</Grupo>
              {f.lista?.length ? (
                <Parrafos
                  p={p}
                  vacio=""
                  textos={f.lista.map(
                    (x) =>
                      `${x.iniciales || "—"} · ${[x.codigo, x.complemento].filter(Boolean).join(" ") || "—"}${
                        x.subidaEn
                          ? ` · subida ${fechaNumerica(paredEnZona(new Date(x.subidaEn), zona).slice(0, 10))}`
                          : ""
                      }`,
                  )}
                />
              ) : null}
            </View>
          ))
        ) : (
          <Text style={t({ fontSize: 6.8, color: p.sec })}>Nada quedó fuera.</Text>
        )}

        <Seccion p={p}>9. Firmas</Seccion>
        <Firmas p={p} nombres={firmantes(acta)} />
        <Pie
          m={membrete}
          p={p}
          margen={MARGEN_HZ}
          texto="Documento generado al cerrar la junta, para imprimir y firmar a mano. La app guarda este contenido tal como se generó."
        />
      </Page>
    </Document>
  );
}
