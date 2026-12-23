import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui";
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
  resumenPorServicio,
  textoDesacuerdo,
} from "@/lib/dominio/quirofano/mesa/acta";
import { jornadaDe, rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { diaLargo, semanaCorta, tiempoDeSala } from "@/lib/dominio/quirofano/mesa/oficial";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ActaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Seccion({
  titulo,
  vacio,
  children,
}: {
  titulo: string;
  vacio: string;
  children: ReactNode[];
}) {
  return (
    <section>
      <h4>{titulo}</h4>
      {children.length ? <ul>{children}</ul> : <p className="nada">{vacio}</p>}
    </section>
  );
}

function Renglon({
  texto,
  detalle,
  lado,
  tono,
}: {
  texto: ReactNode;
  detalle?: ReactNode;
  lado?: ReactNode;
  tono?: "si" | "no";
}) {
  return (
    <li>
      <span>
        {texto}
        {detalle ? <small>{detalle}</small> : null}
      </span>
      {lado ? <span data-tono={tono}>{lado}</span> : null}
    </li>
  );
}

const Codigo = ({ children }: { children: string | null }) =>
  children ? <span className="cod">{children}</span> : null;

/**
 * El acta versión 2 para leer en pantalla (maqueta «acta-colegiada», vista «Leer»): el mismo orden
 * que el papel, que termina en firmas, y después el anexo semanal «La semana como quedó», por día,
 * con cada cirugía. Las hojas se ven en la vista previa de «Imprimir acta» (el PDF mismo).
 */
export function ActaConAnexo({ acta }: { acta: ActaMesa }) {
  const e = acta.encabezado;
  const junta = e.juntaEn ? paredEnZona(new Date(e.juntaEn), e.zona) : "";
  const cerrada = e.cerradaEn ? paredEnZona(new Date(e.cerradaEn), e.zona) : "";
  const pasados = porResponsable(acta, acta.compromisosPasados).flatMap((g) => g.compromisos);
  const nuevos = porResponsable(acta, acta.compromisosNuevos).flatMap((g) => g.compromisos);
  const anexo = anexoSemanal(acta);
  const total = anexo.dias.reduce((a, d) => a + d.total, 0);
  const cerrados = diasCerrados(anexo);
  return (
    <div className="mesa-acta2" data-vista-acta="" data-acta-version="2">
      <header>
        <b>{e.hospital}</b>
        <h3>Acta de la sesión colegiada{e.numero ? ` núm. ${e.numero}` : ""}</h3>
        <p>
          {[
            junta ? `${diaLargo(junta.slice(0, 10))}, ${junta.slice(11, 16)}` : null,
            cerrada ? `cerrada a las ${cerrada.slice(11, 16)}` : null,
            e.moderador ? `moderó ${e.moderador}` : null,
            e.desde ? `semana ${semanaCorta(e.desde)}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </header>
      <Seccion
        titulo={`Asistentes · ${acta.asistentes.length}`}
        vacio="Nadie quedó registrado: cada presente firma en el papel."
      >
        {acta.asistentes.map((a, i) => (
          <Renglon
            key={i}
            texto={a.nombre}
            detalle={[cargoConModeracion(acta, a), a.servicio].filter(Boolean).join(", ")}
            lado={ORIGEN_ASISTENTE[a.origen]}
          />
        ))}
      </Seccion>
      <Seccion titulo="Compromisos de la sesión anterior" vacio="Sin compromisos anteriores.">
        {pasados.map((k) => (
          <Renglon
            key={k.id}
            texto={k.texto}
            detalle={`${nombreServicio(acta, k.responsableServicioHospitalId)} · ${cirugiaDeCompromisoCorta(acta, k)}`}
            lado={ESTADO_COMPROMISO[k.estado]}
            tono={k.estado === "cumplido" ? "si" : k.estado === "no_cumplido" ? "no" : undefined}
          />
        ))}
      </Seccion>
      <Seccion titulo="Resumen por servicio" vacio="Sin cirugías con lugar.">
        {resumenPorServicio(acta).map((r) => (
          <Renglon
            key={r.servicio}
            texto={r.servicio}
            detalle={[
              r.minutos ? `${tiempoDeSala(r.minutos)} de sala` : null,
              r.completos ? plural(r.completos, "turno completo", "turnos completos") : null,
              r.fuera ? plural(r.fuera, "quedó fuera", "quedaron fuera") : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            lado={plural(r.cirugias, "cirugía", "cirugías")}
          />
        ))}
      </Seccion>
      <Seccion titulo="Cesiones y desacuerdos" vacio="No hubo cesiones ni desacuerdos.">
        {[
          ...acta.cesiones.map((x, i) => (
            <Renglon
              key={`c${i}`}
              texto={
                <>
                  <b>Cesión.</b> {x}
                </>
              }
            />
          )),
          ...acta.desacuerdos.map((x, i) => (
            <Renglon
              key={`d${i}`}
              texto={
                <>
                  <b>Desacuerdo.</b> {textoDesacuerdo(x)}
                </>
              }
            />
          )),
        ]}
      </Seccion>
      <Seccion titulo="Quedaron fuera" vacio="Todas las cirugías subidas quedaron con lugar.">
        {acta.fuera.flatMap((f) =>
          (f.lista ?? []).map((x, i) => (
            <Renglon
              key={`${f.servicioHospitalId}${i}`}
              texto={
                <>
                  <Codigo>{x.codigo}</Codigo>
                  {x.complemento}
                </>
              }
              detalle={`${x.iniciales || "—"} · ${f.nombre ?? f.servicio}`}
              lado={
                x.subidaEn ? `desde ${diaYMes(paredEnZona(new Date(x.subidaEn), e.zona))}` : null
              }
            />
          )),
        )}
      </Seccion>
      <Seccion titulo="Compromisos nuevos" vacio="Sin compromisos nuevos.">
        {nuevos.map((k) => (
          <Renglon
            key={k.id}
            texto={k.texto}
            detalle={[
              nombreServicio(acta, k.responsableServicioHospitalId),
              k.responsablePersona,
              cirugiaDeCompromisoCorta(acta, k),
            ]
              .filter(Boolean)
              .join(" · ")}
            lado={k.paraFecha ? diaCorto(k.paraFecha) : null}
          />
        ))}
      </Seccion>
      <section>
        <h4>Firmas</h4>
        <div className="mesa-firmas">
          {firmantesConCargo(acta).map((f, i) => (
            <div key={i}>
              <b>{f.nombre}</b>
              <span className="text-texto-secundario">{f.detalle}</span>
            </div>
          ))}
        </div>
      </section>
      <section data-anexo-semanal="">
        <h4>{ANEXO_SEMANAL}</h4>
        <p className="nada">
          {plural(total, "cirugía", "cirugías")}
          {cerrados ? `. ${cerrados}` : ""}
        </p>
        {anexo.dias.map((d) => (
          <details key={d.fecha}>
            <summary>
              <b>{diaLargo(d.fecha)}</b>
              <span>{d.total ? plural(d.total, "cirugía", "cirugías") : "Libre"}</span>
              <Icono nombre="chevron-abajo" tamano={18} />
            </summary>
            {d.salas.map((s) => (
              <div key={s.id}>
                {s.celdas
                  .filter((c) => c.abierto)
                  .map((c) => (
                    <div key={c.turno}>
                      <h5>
                        {s.nombre} · {rotuloTurno(c.turno, jornadaDe(d.fecha))}
                      </h5>
                      {c.cirugias.length ? (
                        <ul>
                          {c.cirugias.map((x, i) => (
                            <Renglon
                              key={i}
                              texto={
                                <>
                                  <Codigo>{x.codigo}</Codigo>
                                  {x.complemento}
                                </>
                              }
                              detalle={
                                <>
                                  {x.horario} · {x.servicio} · {pacienteActa(x)}
                                  {x.turnoCompleto ? " · turno completo" : ""}
                                  <br />
                                  {x.cirujano ?? "Cirujano sin asignar"}
                                </>
                              }
                            />
                          ))}
                        </ul>
                      ) : (
                        <p className="nada">Libre</p>
                      )}
                    </div>
                  ))}
              </div>
            ))}
          </details>
        ))}
      </section>
    </div>
  );
}
