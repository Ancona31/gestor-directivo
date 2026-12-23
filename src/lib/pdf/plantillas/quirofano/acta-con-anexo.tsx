import { Fragment, type ReactNode } from "react";
import { Document, Page, Text, View, type Styles } from "@react-pdf/renderer";
import { fechaNumerica, momentoLargo, textoSemana } from "@/lib/dominio/quirofano/acta-colegiada";
import { mayuscula } from "@/lib/dominio/quirofano/dia";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  ANEXO_SEMANAL,
  anexoSemanal,
  cargoConModeracion,
  cirugiaDeCompromisoCorta,
  diasCerrados,
  diaYMes,
  ESTADO_COMPROMISO,
  firmantesConCargo,
  nombreServicio,
  ORIGEN_ASISTENTE,
  pacienteActa,
  porResponsable,
  procedimientoActa,
  resumenPorServicio,
  textoDesacuerdo,
  turnosSinCirugias,
  type AnexoSemanal,
  type CirugiaAnexo,
  type DiaAnexo,
} from "@/lib/dominio/quirofano/mesa/acta";
import { abrevTurno, jornadaDe, rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { diaLargo, tiempoDeSala } from "@/lib/dominio/quirofano/mesa/oficial";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ActaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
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
 * Acta de la sesión colegiada con su anexo semanal (maqueta «acta-colegiada», aprobada; contenido
 * versión 2, 1257). Primero el acta, que termina en las firmas; después, en hoja aparte, el anexo «La
 * semana como quedó»: una hoja general y el detalle de cada cirugía por día, sala y turno. Paciente
 * con iniciales y edad. Se imprime lo CONGELADO al cerrar. Las actas de antes (sin versión) siguen
 * con `PlantillaActaMesa`. No es el «Anexo al acta» (cambios posteriores al cierre, `acta.tsx`).
 */

type Estilo = Styles[string];
const t = (x: Estilo): Estilo => ({ fontFamily: FUENTE, fontSize: 8, lineHeight: 1.3, ...x });
const LINEA = 0.5;
/** Alto de un renglón de texto y de una cirugía en el detalle (para no dejar un título solo). */
const RENGLON = 10.4;
const CIRUGIA = RENGLON * 4;
const conteo = (n: number) => `${n} ${n === 1 ? "cirugía" : "cirugías"}`;

function Titulo({ children, presencia = 48 }: { children: ReactNode; presencia?: number }) {
  return (
    <Text
      minPresenceAhead={presencia}
      style={t({ fontSize: 9.6, fontWeight: PESO.semi, marginTop: 10, marginBottom: 3 })}
    >
      {children}
    </Text>
  );
}
const Nada = ({ p, children }: { p: Paleta; children: ReactNode }) => (
  <Text style={t({ color: p.sec })}>{children}</Text>
);

interface Columna {
  titulo: string;
  ancho: number;
  derecha?: boolean;
  fuerte?: boolean;
}

/** Tabla sin fondos: la cabecera se repite en cada hoja y ningún renglón se parte. */
function Tabla({
  p,
  columnas,
  filas,
  total,
}: {
  p: Paleta;
  columnas: Columna[];
  filas: string[][];
  total?: string[];
}) {
  const fila = (v: string[], peso: number, arriba = false, tam = 8) => (
    <View
      style={{
        flexDirection: "row",
        ...(arriba
          ? { borderTopWidth: 0.8, borderColor: p.tinta }
          : { borderBottomWidth: LINEA, borderColor: p.rejilla }),
      }}
    >
      {columnas.map((c, i) => (
        <Text
          key={c.titulo}
          style={t({
            flexGrow: c.ancho,
            flexBasis: 0,
            fontSize: tam,
            fontWeight: c.fuerte ? PESO.semi : peso,
            textAlign: c.derecha ? "right" : "left",
            paddingVertical: 2.6,
            paddingLeft: i ? 5 : 0,
            paddingRight: 5,
          })}
        >
          {v[i]}
        </Text>
      ))}
    </View>
  );
  return (
    <View>
      <View fixed style={{ borderBottomWidth: 0.4, borderColor: p.tinta }}>
        {fila(
          columnas.map((c) => c.titulo),
          PESO.semi,
          false,
          7.4,
        )}
      </View>
      {filas.map((f, i) => (
        <View key={i} wrap={false}>
          {fila(f, PESO.regular)}
        </View>
      ))}
      {total ? <View wrap={false}>{fila(total, PESO.semi, true)}</View> : null}
    </View>
  );
}

function Firmas({ p, acta }: { p: Paleta; acta: ActaMesa }) {
  const lista = firmantesConCargo(acta);
  const l = lista.length
    ? lista
    : Array.from({ length: 12 }, () => ({ nombre: "Nombre y firma", detalle: "" }));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {l.map((f, i) => (
        <View key={i} wrap={false} style={{ width: "25%", paddingRight: 18, paddingTop: 32 }}>
          <View style={{ borderTopWidth: 0.7, borderColor: p.tinta, paddingTop: 2 }}>
            <Text style={t({ fontWeight: PESO.semi })}>{f.nombre}</Text>
            {f.detalle ? <Text style={t({ fontSize: 7.4 })}>{f.detalle}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const caja = (p: Paleta, extra?: Estilo): Estilo => ({
  borderRightWidth: LINEA,
  borderColor: p.rejilla,
  paddingVertical: 3.5,
  paddingHorizontal: 5,
  ...extra,
});
const COLUMNA: Estilo = { flexGrow: 1, flexBasis: 0 };
const ANCHO_SALA = 74;

function Renglon({
  p,
  sala,
  cabeza = false,
  children,
}: {
  p: Paleta;
  sala: string;
  cabeza?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        borderLeftWidth: LINEA,
        borderBottomWidth: cabeza ? 0.9 : LINEA,
        borderColor: cabeza ? p.tinta : p.rejilla,
        ...(cabeza ? { borderTopWidth: 0.9 } : {}),
      }}
    >
      <View style={caja(p, { width: ANCHO_SALA })}>
        <Text style={t({ fontSize: 7.6, fontWeight: PESO.semi })}>{sala}</Text>
      </View>
      {children}
    </View>
  );
}

/** La hoja general: salas × días; en cada celda los turnos que abren y quién los tiene. */
function General({ p, a }: { p: Paleta; a: AnexoSemanal }) {
  const cerrados = diasCerrados(a);
  return (
    <>
      <View>
        <View fixed>
          <Renglon p={p} sala="Sala" cabeza>
            {a.dias.map((d) => (
              <View key={d.fecha} style={caja(p, COLUMNA)}>
                <Text style={t({ fontSize: 7.6, fontWeight: PESO.semi })}>
                  {mayuscula(diaCorto(d.fecha))}
                </Text>
              </View>
            ))}
          </Renglon>
        </View>
        {a.salas.map((s) => (
          <View key={s.id} wrap={false}>
            <Renglon p={p} sala={s.nombre}>
              {a.dias.map((d) => {
                const abren = a.celdas(s.id, d.fecha).filter((c) => c.abierto);
                return (
                  <View key={d.fecha} style={caja(p, COLUMNA)}>
                    {abren.length ? (
                      abren.map((c) => (
                        <View key={c.turno} style={{ flexDirection: "row" }}>
                          <Text style={t({ fontSize: 7, color: p.sec, width: 30 })}>
                            {abrevTurno(c.turno, jornadaDe(d.fecha))}
                          </Text>
                          <Text
                            style={t({
                              fontSize: 7.4,
                              ...COLUMNA,
                              ...(c.cirugias.length ? { fontWeight: PESO.semi } : { color: p.sec }),
                            })}
                          >
                            {c.cirugias
                              .map((x) => `${x.servicio}${x.turnoCompleto ? " completo" : ""}`)
                              .join(", ") || "libre"}
                          </Text>
                        </View>
                      ))
                    ) : (
                      <Text style={t({ fontSize: 7.4, color: p.sec })}>Cerrada</Text>
                    )}
                  </View>
                );
              })}
            </Renglon>
          </View>
        ))}
      </View>
      {cerrados ? (
        <Text style={t({ fontSize: 7.6, color: p.sec, marginTop: 3 })}>{cerrados}</Text>
      ) : null}
    </>
  );
}

function Cirugia({ p, c, ultima }: { p: Paleta; c: CirugiaAnexo; ultima: boolean }) {
  return (
    <View wrap={false} style={{ paddingBottom: ultima ? 0 : 5 }}>
      <Text style={t({})}>
        <Text style={{ fontWeight: PESO.semi }}>{c.horario}</Text>
        {"   "}
        <Text style={{ fontWeight: PESO.semi, color: p.inst }}>{c.servicio}</Text>
        {`   ${pacienteActa(c)}${c.turnoCompleto ? " · turno completo" : ""}`}
      </Text>
      <Text style={t({ fontWeight: PESO.semi })}>{procedimientoActa(c)}</Text>
      <Text style={t({ fontSize: 7.6 })}>{c.cirujano ?? "Cirujano sin asignar"}</Text>
    </View>
  );
}

/**
 * La hoja donde empieza un bloque: la anota un texto vacío que va antes, en cada pasada de react-pdf
 * (la última es la buena); así el título repetido sabe si «continúa».
 */
function marcaDeHoja() {
  let hoja = 0;
  return {
    anotar(n: number) {
      hoja = n;
      return "";
    },
    yaPaso: (n: number) => n > hoja,
  };
}

/** El detalle de un día: salas × turnos con cirugías. El título se repite si pasa a otra hoja. */
function Dia({ p, d }: { p: Paleta; d: DiaAnexo }) {
  const titulo = diaLargo(d.fecha);
  if (!d.total)
    return (
      <>
        <Titulo presencia={RENGLON * 2}>{`${titulo} · sin cirugías programadas`}</Titulo>
        <Nada p={p}>
          {`Abierta y libre: ${d.salas
            .map(
              (s) =>
                `${s.nombre} (${s.celdas
                  .filter((c) => c.abierto)
                  .map((c) => rotuloTurno(c.turno, jornadaDe(d.fecha)).toLowerCase())
                  .join(", ")})`,
            )
            .join("; ")}.`}
        </Nada>
      </>
    );
  const primera = d.salas[0].celdas.reduce((n, c) => Math.max(n, c.cirugias.length), 1);
  const libres = turnosSinCirugias(d);
  const inicio = marcaDeHoja();
  return (
    <>
      {/* Reserva: título, cabecera y la primera sala juntos (si no caben, empieza en otra hoja). */}
      <Text
        minPresenceAhead={44 + primera * CIRUGIA}
        style={{ fontFamily: FUENTE, fontSize: 1 }}
        render={({ pageNumber }) => inicio.anotar(pageNumber)}
      />
      <View style={{ marginTop: 10 }}>
        <View fixed>
          {/* Sin `lineHeight`: con él, react-pdf no dibuja un texto con `render`. */}
          <Text
            style={{ fontFamily: FUENTE, fontSize: 9.6, fontWeight: PESO.semi, marginBottom: 4 }}
            render={({ pageNumber }) =>
              `${titulo} ${inicio.yaPaso(pageNumber) ? "(continúa)" : `· ${conteo(d.total)}`}`
            }
          />
          <Renglon p={p} sala="Sala" cabeza>
            {d.turnos.map((tu) => (
              <View key={tu} style={caja(p, COLUMNA)}>
                <Text style={t({ fontSize: 7.6, fontWeight: PESO.semi })}>
                  {rotuloTurno(tu, jornadaDe(d.fecha))}
                </Text>
              </View>
            ))}
          </Renglon>
        </View>
        {d.salas.map((s, i) => {
          // Una sala con muchísimas cirugías sí puede pasar de hoja (nunca una cirugía a la mitad).
          const muchas = s.celdas.some((c) => c.cirugias.length > 9);
          return (
            <View key={s.id} wrap={muchas}>
              <Renglon p={p} sala={s.nombre}>
                {d.turnos.map((tu) => {
                  const c = s.celdas.find((x) => x.turno === tu)!;
                  return (
                    <View key={tu} style={caja(p, COLUMNA)}>
                      {c.cirugias.length ? (
                        c.cirugias.map((x, j) => (
                          <Cirugia key={j} p={p} c={x} ultima={j === c.cirugias.length - 1} />
                        ))
                      ) : (
                        <Text style={t({ color: p.sec })}>{c.abierto ? "Libre" : "Cerrada"}</Text>
                      )}
                    </View>
                  );
                })}
              </Renglon>
              {libres && i === d.salas.length - 1 ? (
                <Text style={t({ fontSize: 7.6, color: p.sec, marginTop: 3 })}>{libres}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </>
  );
}

export function PlantillaActaConAnexo({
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
  const junta = e.juntaEn ? paredEnZona(new Date(e.juntaEn), zona) : "";
  const cerrada = paredEnZona(new Date(e.cerradaEn || generadaEn), zona);
  const campos: [string, string][] = [
    ["Acta núm.", numero],
    ["Semana", `${fechaNumerica(e.desde).slice(0, 5)}–${fechaNumerica(e.hasta)}`],
    ["Junta", junta ? `${fechaNumerica(junta)} ${junta.slice(11, 16)}` : "—"],
    ["Cerrada", `${fechaNumerica(cerrada)} ${cerrada.slice(11, 16)}`],
  ];
  const pasados = porResponsable(acta, acta.compromisosPasados).flatMap((g) => g.compromisos);
  const nuevos = porResponsable(acta, acta.compromisosNuevos).flatMap((g) => g.compromisos);
  const resumen = resumenPorServicio(acta);
  const suma = (k: "cirugias" | "completos" | "minutos" | "fuera") =>
    resumen.reduce((a, r) => a + r[k], 0);
  const anexo = anexoSemanal(acta);
  const nombre = (id: string) => nombreServicio(acta, id);
  const pagina: Estilo = {
    fontFamily: FUENTE,
    color: p.tinta,
    backgroundColor: "#FFFFFF",
    paddingTop: MARGEN_HZ.arriba,
    paddingBottom: MARGEN_HZ.abajo,
    paddingHorizontal: MARGEN_HZ.lados + 6,
  };
  const margen = { lados: MARGEN_HZ.lados + 6 };
  return (
    <Document
      title={`Acta de la colegiada ${numero}`}
      subject={e.hospital}
      creator="Argus"
      producer="Argus"
      language="es-MX"
    >
      <Page size="LETTER" orientation="landscape" style={pagina}>
        <View fixed>
          <Cabecera
            m={membrete}
            p={p}
            documento="Acta de la sesión colegiada de quirófano"
            campos={campos}
            vertical={false}
          />
        </View>
        <Text style={t({ fontSize: 14, fontWeight: PESO.semi, marginBottom: 2 })}>
          Acta de la sesión colegiada de quirófano
        </Text>
        <Text style={t({ fontSize: 8.6 })}>
          {e.juntaEn ? `${mayuscula(momentoLargo(e.juntaEn, zona))}. ` : ""}
          {`Cerrada ${cerrada.slice(0, 10) === junta.slice(0, 10) ? `a las ${cerrada.slice(11, 16)}` : `el ${momentoLargo(e.cerradaEn || generadaEn, zona)}`}. Moderó: `}
          <Text style={{ fontWeight: PESO.semi }}>{e.moderador ?? "—"}</Text>
          {`. Reparte la ${textoSemana(e.desde, e.hasta)}.`}
        </Text>

        <Titulo>{`1. Asistentes (${acta.asistentes.length})`}</Titulo>
        {acta.asistentes.length ? (
          <Tabla
            p={p}
            columnas={[
              { titulo: "Nombre", ancho: 2.2 },
              { titulo: "Cargo", ancho: 2 },
              { titulo: "Servicio", ancho: 2 },
              { titulo: "Registro", ancho: 1.4 },
            ]}
            filas={acta.asistentes.map((a) => [
              a.nombre,
              cargoConModeracion(acta, a),
              a.servicio ?? "—",
              ORIGEN_ASISTENTE[a.origen],
            ])}
          />
        ) : (
          <Nada p={p}>
            Nadie quedó registrado en la app: cada presente firma con su nombre y cargo.
          </Nada>
        )}

        <Titulo>2. Compromisos de la sesión anterior</Titulo>
        {pasados.length ? (
          <Tabla
            p={p}
            columnas={[
              { titulo: "Responsable", ancho: 1.5 },
              { titulo: "Compromiso", ancho: 2.4 },
              { titulo: "Cirugía", ancho: 2.6 },
              { titulo: "Resultado", ancho: 0.9, fuerte: true },
            ]}
            filas={pasados.map((k) => [
              nombre(k.responsableServicioHospitalId),
              k.texto,
              cirugiaDeCompromisoCorta(acta, k),
              ESTADO_COMPROMISO[k.estado],
            ])}
          />
        ) : (
          <Nada p={p}>Sin compromisos anteriores.</Nada>
        )}

        <Titulo>3. Resumen por servicio</Titulo>
        {resumen.length ? (
          <Tabla
            p={p}
            columnas={[
              { titulo: "Servicio", ancho: 2.4 },
              { titulo: "Cirugías", ancho: 1, derecha: true },
              { titulo: "Días con cirugía", ancho: 1, derecha: true },
              { titulo: "Turnos completos", ancho: 1, derecha: true },
              { titulo: "Tiempo de sala", ancho: 1, derecha: true },
              { titulo: "Quedaron fuera", ancho: 1, derecha: true },
            ]}
            filas={resumen.map((r) => [
              r.servicio,
              String(r.cirugias),
              r.dias ? String(r.dias) : "—",
              r.completos ? String(r.completos) : "—",
              r.minutos ? tiempoDeSala(r.minutos) : "—",
              r.fuera ? String(r.fuera) : "—",
            ])}
            total={[
              "Total",
              String(suma("cirugias")),
              "",
              String(suma("completos")),
              tiempoDeSala(suma("minutos")),
              String(suma("fuera")),
            ]}
          />
        ) : (
          <Nada p={p}>Sin cirugías con lugar.</Nada>
        )}

        <Titulo presencia={RENGLON * 2}>4. Cesiones y desacuerdos</Titulo>
        {acta.cesiones.length || acta.desacuerdos.length ? (
          <>
            {acta.cesiones.map((x, i) => (
              <Text key={`c${i}`} wrap={false} style={t({ marginBottom: 1.5 })}>
                <Text style={{ fontWeight: PESO.semi }}>Cesión. </Text>
                {x}
              </Text>
            ))}
            {acta.desacuerdos.map((x, i) => (
              <Text key={`d${i}`} wrap={false} style={t({ marginBottom: 1.5 })}>
                <Text style={{ fontWeight: PESO.semi }}>Desacuerdo. </Text>
                {textoDesacuerdo(x)}
              </Text>
            ))}
          </>
        ) : (
          <Nada p={p}>No hubo cesiones ni desacuerdos.</Nada>
        )}

        <Titulo>5. Quedaron fuera</Titulo>
        {acta.fuera.length ? (
          <Tabla
            p={p}
            columnas={[
              { titulo: "Servicio", ancho: 1.6 },
              { titulo: "Paciente", ancho: 0.7 },
              { titulo: "Procedimiento", ancho: 4 },
              { titulo: "En cola desde", ancho: 0.9 },
            ]}
            filas={acta.fuera.flatMap((f) =>
              (f.lista ?? []).map((x) => [
                f.nombre ?? f.servicio,
                x.iniciales || "—",
                procedimientoActa(x),
                x.subidaEn ? diaYMes(paredEnZona(new Date(x.subidaEn), zona)) : "—",
              ]),
            )}
          />
        ) : (
          <Nada p={p}>Todas las cirugías subidas quedaron con lugar.</Nada>
        )}

        <Titulo>6. Compromisos nuevos</Titulo>
        {nuevos.length ? (
          <Tabla
            p={p}
            columnas={[
              { titulo: "Responsable", ancho: 1.5 },
              { titulo: "Compromiso", ancho: 2.5 },
              { titulo: "Cirugía", ancho: 2.7 },
              { titulo: "Para", ancho: 0.6 },
              { titulo: "Persona", ancho: 1.6 },
            ]}
            filas={nuevos.map((k) => [
              nombre(k.responsableServicioHospitalId),
              k.texto,
              cirugiaDeCompromisoCorta(acta, k),
              k.paraFecha ? diaCorto(k.paraFecha) : "—",
              k.responsablePersona ?? "—",
            ])}
          />
        ) : (
          <Nada p={p}>Sin compromisos nuevos.</Nada>
        )}

        <Titulo presencia={80}>7. Firmas</Titulo>
        {/* Sin `lineHeight`: con él, react-pdf no dibuja un texto con `render`. */}
        <Text
          minPresenceAhead={64}
          style={{ fontFamily: FUENTE, fontSize: 8 }}
          render={({ totalPages, subPageTotalPages }) => {
            const n = (totalPages ?? 0) - (subPageTotalPages ?? 0);
            return `Quienes firman están de acuerdo con esta acta y con su anexo semanal «La semana como quedó»${n > 0 ? ` (${n} ${n === 1 ? "hoja" : "hojas"})` : ""}.`;
          }}
        />
        <Firmas p={p} acta={acta} />
        <Pie m={membrete} p={p} margen={margen} texto="Se imprime y se firma en papel." />
      </Page>

      <Page size="LETTER" orientation="landscape" style={pagina}>
        <View fixed>
          <Cabecera
            m={membrete}
            p={p}
            documento={`Anexo semanal del acta núm. ${numero}`}
            campos={campos}
            vertical={false}
          />
        </View>
        <Text style={t({ fontSize: 12, fontWeight: PESO.semi, marginBottom: 5 })}>
          {ANEXO_SEMANAL}
        </Text>
        {anexo.salas.length ? (
          <>
            <General p={p} a={anexo} />
            {anexo.dias.map((d) => (
              <Fragment key={d.fecha}>
                <Dia p={p} d={d} />
              </Fragment>
            ))}
          </>
        ) : (
          <Nada p={p}>Ninguna sala abrió esa semana.</Nada>
        )}
        <Pie
          m={membrete}
          p={p}
          margen={margen}
          texto="Paciente con iniciales y edad. Horas de sala: entrada del paciente, anestesia, cirugía, salida y aseo."
        />
      </Page>
    </Document>
  );
}
