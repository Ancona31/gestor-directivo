"use client";

import { Fragment } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Boton, Hoja } from "@/componentes/ui";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  cirugiaDeCompromiso,
  conAnexoSemanal,
  ESTADO_COMPROMISO,
  firmantes,
  lugarActa,
  ORIGEN_ASISTENTE,
  porResponsable,
  rejillaActa,
} from "@/lib/dominio/quirofano/mesa/acta";
import { abrevTurno, jornadaDe, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { diaLargo, semanaCorta, tiempoDeSala } from "@/lib/dominio/quirofano/mesa/oficial";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ActaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { ActaConAnexo } from "./ActaConAnexo";
import "./impresos.css";

export interface PropsVistaPreviaActa {
  acta: ActaMesa;
  abierta: boolean;
  alCerrar(): void;
  /** Antes del cierre: «Cerrar y generar el acta». */
  alCerrarJunta?: () => void;
  cerrando?: boolean;
}

/** La ruta del PDF del acta (solo moderadores: lo comprueba la base). */
export const rutaActa = (actaId: string) => `/api/quirofano/pdf?tipo=acta&acta=${actaId}`;

/**
 * El acta de la junta en pantalla (mesa-decisiones §14; maqueta «Acta de la junta»): antes del
 * cierre, «así quedará» con «Cerrar y generar el acta»; después, la congelada con «Imprimir acta»
 * (PDF; se firma en papel). Paciente con iniciales; sin suspendidas ni operadas.
 */
export function VistaPreviaActa({
  acta,
  abierta,
  alCerrar,
  alCerrarJunta,
  cerrando = false,
}: PropsVistaPreviaActa) {
  const e = acta.encabezado;
  const lista = acta.congelada && acta.actaId;
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={lista ? "Acta de la junta" : "Cerrar la junta"}
      descripcion={
        lista ? "Se imprime y se firma en papel" : "Así quedará el acta; al cerrar se genera"
      }
      tamano="amplio"
      acciones={
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          {lista ? (
            <>
              <span className="mr-auto basis-full text-pie text-texto-secundario sm:basis-auto">
                Solo la imprimen los moderadores
              </span>
              <Boton variante="gris" onClick={alCerrar}>
                Cerrar
              </Boton>
              <HojaImprimirPDF
                ruta={rutaActa(acta.actaId!)}
                titulo={`Acta núm. ${e.numero ?? ""}`}
                descripcion={
                  conAnexoSemanal(acta)
                    ? "El acta con sus firmas y el anexo semanal, para firmar en papel."
                    : "El acta de la junta, para firmar en papel."
                }
                orientacion="horizontal"
                sujeto="El acta"
                tituloVista={`Vista previa: acta ${e.numero ?? ""}`}
                archivo={`acta-colegiada-${(e.numero ?? "").replace(/[^0-9A-Za-z-]+/g, "-")}.pdf`}
                errorGenerico="No se pudo generar el acta. Vuelve a intentarlo."
                disparador={
                  <Boton variante="relleno" icono="imprimir" data-imprimir-acta="">
                    Imprimir acta
                  </Boton>
                }
              />
            </>
          ) : (
            <>
              <Boton variante="gris" onClick={alCerrar}>
                Seguir en la junta
              </Boton>
              {alCerrarJunta ? (
                <Boton
                  variante="relleno"
                  cargando={cerrando}
                  onClick={alCerrarJunta}
                  data-cerrar-junta=""
                >
                  Cerrar y generar el acta
                </Boton>
              ) : null}
            </>
          )}
        </div>
      }
    >
      {/* Un acta de antes de 1257 se abre como se guardó: sin completarle nada. */}
      {conAnexoSemanal(acta) ? <ActaConAnexo acta={acta} /> : <ActaAnterior acta={acta} />}
    </Hoja>
  );
}

/** El acta de la mesa anterior al anexo semanal (1175): el mismo formato de siempre. */
function ActaAnterior({ acta }: { acta: ActaMesa }) {
  const e = acta.encabezado;
  const pasados = porResponsable(acta, acta.compromisosPasados);
  const nuevos = porResponsable(acta, acta.compromisosNuevos);
  const r = rejillaActa(acta);
  const junta = e.juntaEn ? paredEnZona(new Date(e.juntaEn), e.zona) : "";
  return (
    <div className="mesa-papel" data-vista-acta="">
      <div className="mesa-papel-encabezado">
        <div>
          <b className="text-encabezado">{e.hospital}</b>
          <span className="text-subencabezado text-texto-secundario">
            Acta de la junta colegiada de quirófano
            {junta ? ` · ${diaLargo(junta.slice(0, 10)).toLowerCase()}` : ""}
            {e.desde ? ` · semana ${semanaCorta(e.desde)}` : ""}
          </span>
        </div>
        {e.numero ? (
          <span className="text-pie font-semibold text-texto-secundario">Núm. {e.numero}</span>
        ) : null}
      </div>

      <h4>Asistentes · {acta.asistentes.length}</h4>
      {acta.asistentes.length ? (
        <ul>
          {acta.asistentes.map((a, i) => (
            <li key={i}>
              <b>{a.nombre}</b>
              {a.cargo ? ` · ${a.cargo}` : ""}{" "}
              <span className="text-texto-secundario">
                ({ORIGEN_ASISTENTE[a.origen].toLowerCase()})
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-subencabezado text-texto-secundario">
          Nadie quedó registrado: cada presente firma en el papel.
        </p>
      )}

      <h4>Revisión de compromisos de la junta pasada</h4>
      {pasados.length ? (
        pasados.map((g) => (
          <Fragment key={g.servicioHospitalId}>
            <p className="gr">{g.servicio}</p>
            <ul>
              {g.compromisos.map((k) => (
                <li key={k.id}>
                  <b>{ESTADO_COMPROMISO[k.estado]}</b> · {k.texto} — {cirugiaDeCompromiso(k)}
                </li>
              ))}
            </ul>
          </Fragment>
        ))
      ) : (
        <p className="text-subencabezado text-texto-secundario">Sin compromisos pasados.</p>
      )}

      <h4>Cirugías por servicio</h4>
      {acta.cirugias.length ? (
        acta.cirugias.map((s) => (
          <Fragment key={s.servicioHospitalId}>
            <p className="gr">
              {s.nombre ?? s.servicio} · {s.conteo}
            </p>
            <ul>
              {s.lista.map((c, i) => (
                <li key={i}>
                  {lugarActa(c)} · <span className="tabular-nums">{c.horario}</span>
                  {c.duracionMin ? ` (${tiempoDeSala(c.duracionMin)} de sala)` : ""} —{" "}
                  {c.iniciales || "—"}, {c.codigo ? <span className="cod">{c.codigo}</span> : null}
                  {c.complemento}
                </li>
              ))}
            </ul>
          </Fragment>
        ))
      ) : (
        <p className="text-subencabezado text-texto-secundario">Sin cirugías con espacio.</p>
      )}

      <h4>La semana como quedó</h4>
      {r.salas.length ? (
        <>
          <div className="mesa-acta-semana-envoltura">
            <div
              className="mesa-acta-semana"
              style={{ gridTemplateColumns: `5.5rem repeat(${r.dias.length}, minmax(0, 1fr))` }}
              data-semana-acta=""
            >
              <span data-cabeza="" />
              {r.dias.map((d) => (
                <span key={d} data-cabeza="">
                  {diaCorto(d)}
                </span>
              ))}
              {r.salas.map((s) => (
                <Fragment key={s.id}>
                  <span data-cabeza="">{s.nombre}</span>
                  {r.dias.map((d) => (
                    <span key={d} className="flex flex-col gap-0.5">
                      {TURNOS.map((t) => {
                        const b = r.bloques(s.id, d, t);
                        return (
                          <span
                            key={t}
                            className="mesa-acta-turno"
                            aria-label={`${abrevTurno(t, jornadaDe(d))}: ${b.map((x) => x.servicio).join(", ") || "libre"}`}
                          >
                            <span aria-hidden="true">{abrevTurno(t, jornadaDe(d))}</span>
                            {b.map((x, i) => (
                              <i key={i}>{x.completo ? `${x.servicio} ▬` : x.servicio}</i>
                            ))}
                          </span>
                        );
                      })}
                    </span>
                  ))}
                </Fragment>
              ))}
            </div>
          </div>
          <ul className="mesa-acta-semana-lista">
            {r.salas.flatMap((s) =>
              r.dias.flatMap((d) =>
                TURNOS.flatMap((t) => {
                  const b = r.bloques(s.id, d, t);
                  return b.length
                    ? [
                        <li key={`${s.id}${d}${t}`}>
                          {s.nombre} · {diaCorto(d)} · {abrevTurno(t, jornadaDe(d))}:{" "}
                          {b.map((x) => x.servicio).join(" · ")}
                        </li>,
                      ]
                    : [];
                }),
              ),
            )}
          </ul>
        </>
      ) : (
        <p className="text-subencabezado text-texto-secundario">Sin espacios ocupados.</p>
      )}

      {acta.desacuerdos.length ? (
        <>
          <h4>Desacuerdos</h4>
          <ul>
            {acta.desacuerdos.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      ) : null}

      <h4>Cesiones de lugar</h4>
      {acta.cesiones.length ? (
        <ul>
          {acta.cesiones.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="text-subencabezado text-texto-secundario">Ninguna.</p>
      )}

      <h4>Compromisos nuevos por servicio responsable</h4>
      {nuevos.length ? (
        nuevos.map((g) => (
          <Fragment key={g.servicioHospitalId}>
            <p className="gr">{g.servicio}</p>
            <ul>
              {g.compromisos.map((k) => (
                <li key={k.id}>
                  {k.texto} — {cirugiaDeCompromiso(k)}
                  {k.paraFecha ? ` · para ${diaCorto(k.paraFecha)}` : ""}
                  {k.responsablePersona ? ` · ${k.responsablePersona}` : ""}
                </li>
              ))}
            </ul>
          </Fragment>
        ))
      ) : (
        <p className="text-subencabezado text-texto-secundario">Sin compromisos nuevos.</p>
      )}

      <h4>Quedaron fuera · conservan su fecha de subida</h4>
      {acta.fuera.length ? (
        <ul>
          {acta.fuera.flatMap((f) =>
            f.lista?.length
              ? f.lista.map((x, i) => (
                  <li key={`${f.servicioHospitalId}${i}`}>
                    {f.nombre ?? f.servicio}: {x.iniciales || "—"},{" "}
                    {x.codigo ? <span className="cod">{x.codigo}</span> : null}
                    {x.complemento}
                    {x.subidaEn
                      ? ` · subida ${diaCorto(paredEnZona(new Date(x.subidaEn), e.zona).slice(0, 10))}`
                      : ""}
                  </li>
                ))
              : [
                  <li key={f.servicioHospitalId}>
                    {f.nombre ?? f.servicio}: {f.conteo}
                  </li>,
                ],
          )}
        </ul>
      ) : (
        <p className="text-subencabezado text-texto-secundario">Nada.</p>
      )}

      <h4>Firmas</h4>
      <div className="mesa-firmas">
        {firmantes(acta).map((f, i) => (
          <div key={i}>
            <b>{f.nombre}</b>
            {f.cargo ? <span className="text-texto-secundario">{f.cargo}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
