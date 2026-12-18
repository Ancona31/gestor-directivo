"use client";

import { Fragment, type ReactNode } from "react";
import { BurbujaIcono, Icono } from "@/componentes/ui";
import {
  aplicarAcomodo,
  esperaDiasHabiles,
  filtrarIncapacidad,
  NOMBRE_TRAMO_ESTANCIA,
  ordenarExterna,
  ordenarPiso,
  tramoEstancia,
  type OrdenExterna,
  type OrdenPiso,
  type Sentido,
} from "@/lib/dominio/quirofano/colas";
import { fechaCorta } from "@/lib/dominio/quirofano/dia";
import { semaforoEspera } from "@/lib/dominio/quirofano/dias-habiles";
import type { TipoIncapacidad } from "@/lib/dominio/quirofano/incapacidad";
import type {
  ColaPorProgramar as Pestana,
  ColasTablero,
  ContextoTablero,
  PacienteCola,
} from "@/lib/dominio/quirofano/tablero/tipos";
import { proximaAVencer, textoVigencia } from "@/lib/dominio/quirofano/vigencias";
import { Desplazable } from "./Desplazable";
import { CodigoYTexto } from "./CodigoYTexto";
import {
  IconoCaja,
  IconoConBurbuja,
  IconoMaterial,
  PildoraIncapacidad,
  SangreCorta,
} from "./Piezas";

export type FiltroIncapacidad = Record<TipoIncapacidad, boolean>;

export interface AcomodoColas {
  piso: readonly string[] | null;
  externa: readonly string[] | null;
}

export interface PropsColaPorProgramar {
  contexto: ContextoTablero;
  colas: ColasTablero;
  pestana: Pestana;
  alCambiarPestana: (p: Pestana) => void;
  ordenPiso: OrdenPiso;
  ordenExterna: OrdenExterna;
  alCambiarOrdenPiso: (o: OrdenPiso) => void;
  alCambiarOrdenExterna: (o: OrdenExterna) => void;
  /** Acomodo a mano de cada cola (null: el sugerido). */
  acomodo: AcomodoColas;
  alVolverSugerido: (cola: "piso" | "externa") => void;
  filtro: FiltroIncapacidad;
  alCambiarFiltro: (f: FiltroIncapacidad) => void;
  /** Renglón recién reacomodado o devuelto. */
  resaltado?: string | null;
  alTocarPaciente: (p: PacienteCola, ancla: HTMLElement) => void;
  /** Alto máximo de la lista (escritorio). */
  altoLista?: string;
  /** Cajón (QY): botón para ocultarlo. */
  alOcultar?: () => void;
  /** Cajón (QY): la línea corta de cómo se programa desde aquí. */
  pie?: string;
}

/** ¿Se puede arrastrar al tablero? (jefe; no detenido; suspendida solo si se puede reprogramar) */
export function pacienteMovible(p: PacienteCola, ctx: ContextoTablero): boolean {
  return ctx.puedeProgramar && !p.detenido && (!p.suspension || p.suspension.reprogramable);
}

/** Lo que se ve en una cola, en el orden en que se ve. */
export function vistaDeCola(
  cola: "piso" | "externa",
  props: Pick<
    PropsColaPorProgramar,
    "colas" | "ordenPiso" | "ordenExterna" | "acomodo" | "filtro" | "contexto"
  >,
): PacienteCola[] {
  const ctx = {
    hoy: props.contexto.hoy,
    festivos: new Set(Object.keys(props.contexto.festivos)),
    prolongadaDias: props.contexto.prolongadaDias,
  };
  if (cola === "piso") {
    const L = props.colas.piso
      .filter((p) => !p.detenido)
      .map((p) => ({ ...p, diasEstancia: p.diasEstancia ?? 0 }));
    if (props.ordenPiso.modo === "sugerido") {
      const s = ordenarPiso(L, { modo: "sugerido" });
      return props.acomodo.piso ? aplicarAcomodo(s, props.acomodo.piso) : s;
    }
    return ordenarPiso(L, props.ordenPiso);
  }
  const L = filtrarIncapacidad(
    props.colas.externa.map((p) => ({
      ...p,
      prioritaria: !!p.prioritaria,
      enviadaEl: p.enviadaEl ?? props.contexto.hoy,
    })),
    props.filtro,
  );
  if (props.ordenExterna.modo === "sugerido") {
    const s = ordenarExterna(L, { modo: "sugerido" }, ctx);
    return props.acomodo.externa ? aplicarAcomodo(s, props.acomodo.externa) : s;
  }
  return ordenarExterna(L, props.ordenExterna, ctx);
}

function IconosCola({ p, ctx }: { p: PacienteCola; ctx: ContextoTablero }) {
  const L: ReactNode[] = [];
  const venc = p.protocolo ? proximaAVencer(p.protocolo, ctx.hoy, ctx.vigencias) : null;
  if (p.sinProtocolo)
    L.push(
      <IconoConBurbuja
        key="sp"
        titulo="Sin protocolo completo"
        texto={`Falta ${p.sinProtocolo.falta.join(", ").toLowerCase()}`}
        tono="rojo"
      >
        <Icono nombre="atencion" />
      </IconoConBurbuja>,
    );
  else if (venc && venc.dias <= 0)
    L.push(
      <IconoConBurbuja key="v" titulo="Protocolo vencido" texto={textoVigencia(venc)} tono="rojo">
        <Icono nombre="atencion" />
      </IconoConBurbuja>,
    );
  else if (p.avisos?.length || (venc && venc.dias <= 30))
    L.push(
      <IconoConBurbuja
        key="a"
        titulo="Aviso del protocolo"
        texto={p.avisos?.[0] ?? (venc ? textoVigencia(venc) : "")}
        tono="naranja"
      >
        <Icono nombre="atencion" />
      </IconoConBurbuja>,
    );
  if (p.prioritaria && p.origen === "externa")
    L.push(
      <IconoConBurbuja key="pr" titulo="Prioritario" texto="Lo marcó el médico" tono="amarillo">
        <Icono nombre="bandera" />
      </IconoConBurbuja>,
    );
  if (p.archivos)
    L.push(
      <IconoConBurbuja
        key="ar"
        titulo="Archivos del protocolo"
        texto={`${p.archivos} archivo${p.archivos === 1 ? "" : "s"}`}
      >
        <Icono nombre="clip" />
      </IconoConBurbuja>,
    );
  if (p.material) L.push(<IconoMaterial key="m" material={p.material} />);
  else if (p.requiereMaterial)
    L.push(
      <IconoConBurbuja key="m" titulo="Material" texto="Falta pedir el material" tono="rojo">
        <IconoCaja />
      </IconoConBurbuja>,
    );
  if (p.sangre) L.push(<SangreCorta key="s" sangre={p.sangre} />);
  return <span className="qx-mis">{L}</span>;
}

/** Reloj de cadera: horas desde el ingreso (meta: antes de 48). */
function PildoraReloj({ horas }: { horas: number }) {
  const t = `${horas} horas desde el ingreso (meta: antes de 48)`;
  return (
    <BurbujaIcono titulo="Reloj de cadera" texto={t} dentroDeControl retardo={150}>
      <span
        className="qx-pl"
        data-tono={horas >= 48 ? "rojo" : "naranja"}
        role="img"
        aria-label={`Reloj de cadera: ${t}`}
      >
        <Icono nombre="reloj" />
        {horas} h
      </span>
    </BurbujaIcono>
  );
}

function Pista({
  p,
  props,
  resaltarDias,
}: {
  p: PacienteCola;
  props: PropsColaPorProgramar;
  resaltarDias?: "estancia" | "incapacidad" | "espera";
}) {
  const ctx = props.contexto;
  if (p.suspension)
    return (
      <span className="qx-pl" data-tono={p.suspension.reprogramable ? "naranja" : "rojo"}>
        <Icono nombre={p.suspension.reprogramable ? "pausa" : "candado"} />
        Suspendida {fechaCorta(p.suspension.fecha)}
      </span>
    );
  if (p.detenido)
    return (
      <span className="qx-pl" data-tono="rojo">
        {p.detenido.porMaterial ? <IconoCaja /> : <Icono nombre="candado" />}
        {p.detenido.titulo}
      </span>
    );
  if (p.origen === "piso")
    return (
      <>
        <span
          className="qx-espera"
          aria-label={`Cama ${p.cama}, ${p.diasEstancia} días de estancia`}
        >
          <Icono nombre="cama" />
          {p.cama} ·{" "}
          {resaltarDias === "estancia" ? (
            <b className="qx-dhl">{p.diasEstancia} d</b>
          ) : (
            `${p.diasEstancia} d`
          )}
        </span>
        {p.relojCaderaHoras ? <PildoraReloj horas={p.relojCaderaHoras} /> : null}
      </>
    );
  const e = esperaDiasHabiles(
    { id: p.id, prioritaria: !!p.prioritaria, enviadaEl: p.enviadaEl ?? ctx.hoy },
    { hoy: ctx.hoy, festivos: new Set(Object.keys(ctx.festivos)) },
  );
  const color = semaforoEspera(e, ctx.esperaDiasHabiles);
  const txt = `${e} de ${ctx.esperaDiasHabiles} d`;
  return (
    <>
      <PildoraIncapacidad
        incapacidad={p.incapacidad}
        hoy={ctx.hoy}
        umbral={ctx.prolongadaDias}
        conDias={resaltarDias === "incapacidad"}
      />
      <span
        className="qx-espera"
        aria-label={`Esperando fecha: ${e} de ${ctx.esperaDiasHabiles} días hábiles`}
        data-espera={color}
      >
        <i className="qx-punto" style={{ color: `var(--color-${color})` }} />
        {resaltarDias === "espera" ? <b className="qx-dhl">{txt}</b> : txt}
      </span>
    </>
  );
}

function Renglon({
  p,
  props,
  detenido,
  resaltarDias,
}: {
  p: PacienteCola;
  props: PropsColaPorProgramar;
  detenido?: boolean;
  resaltarDias?: "estancia" | "incapacidad" | "espera";
}) {
  const mv = pacienteMovible(p, props.contexto);
  return (
    <div
      className="qx-fila"
      role="button"
      tabIndex={0}
      data-fila-cola={p.id}
      data-arrastre={mv ? `paciente:${p.id}` : undefined}
      data-detenido={detenido ? "" : undefined}
      data-resaltada={props.resaltado === p.id ? "" : undefined}
      data-burbuja-fila=""
      aria-label={`${p.paciente}, ${p.edad} años. ${p.diagnostico}; ${p.procedimiento}. Ver detalle${mv ? "; se puede arrastrar al tablero" : ""}`}
      onClick={(e) => props.alTocarPaciente(p, e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          props.alTocarPaciente(p, e.currentTarget);
        }
      }}
    >
      {mv ? (
        <span className="qx-asa" data-asa="" aria-hidden="true">
          <Icono nombre="asa" />
        </span>
      ) : (
        <span />
      )}
      <div className="qx-fila-b">
        <div className="qx-fila-n">
          <b>{p.paciente}</b>
          <span>{p.edad} años</span>
        </div>
        <div className="qx-fila-x">
          <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} /> ·{" "}
          <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
        </div>
        <div className="qx-fila-m">
          <span className="qx-fila-p">
            <Pista p={p} props={props} resaltarDias={resaltarDias} />
          </span>
          <IconosCola p={p} ctx={props.contexto} />
        </div>
      </div>
    </div>
  );
}

function BotonOrden({
  activo,
  sentido,
  etiqueta,
  descripcion,
  alTocar,
}: {
  activo: boolean;
  sentido: Sentido;
  etiqueta: string;
  descripcion: [string, string];
  alTocar: () => void;
}) {
  const t = descripcion[activo && sentido < 0 ? 1 : 0];
  return (
    <button
      type="button"
      aria-pressed={activo}
      aria-label={`${etiqueta}, ${t}${activo ? "; toca para invertir" : ""}`}
      onClick={alTocar}
    >
      {etiqueta}
      <Icono nombre="chevron-abajo" data-arriba={activo && sentido < 0 ? "" : undefined} />
    </button>
  );
}

/**
 * Cola «Por programar» (quirofano-servicio.md §3): pestañas Piso · Externa · Suspendidas con sus
 * cuentas; órdenes (sugerido o a mano, estancia; incapacidad y espera) y filtros RT/EG; renglones de
 * tres líneas cortas con iconos con burbuja; «Detenidos» al pie de Piso.
 */
export function ColaPorProgramar(props: PropsColaPorProgramar) {
  const { colas, pestana, contexto: ctx } = props;
  const cuenta = (t: TipoIncapacidad) =>
    colas.externa.filter((p) => p.incapacidad?.tipo === t).length;
  const mano =
    pestana !== "suspendidas" &&
    !!props.acomodo[pestana] &&
    (pestana === "piso" ? props.ordenPiso : props.ordenExterna).modo === "sugerido";
  const detenidos = colas.piso.filter((p) => p.detenido);

  let lista: ReactNode;
  if (pestana === "piso") {
    const L = vistaDeCola("piso", props);
    const porEstancia = props.ordenPiso.modo === "estancia";
    let tramo: string | null = null;
    lista = (
      <>
        <div data-cola-lista="piso">
          {L.length ? (
            L.map((p) => {
              const t = tramoEstancia(p.diasEstancia ?? 0);
              const cab = porEstancia && t !== tramo ? ((tramo = t), true) : false;
              return (
                <Fragment key={p.id}>
                  {cab ? (
                    <div className="qx-qgh">
                      {NOMBRE_TRAMO_ESTANCIA[t]}{" "}
                      <i>{L.filter((x) => tramoEstancia(x.diasEstancia ?? 0) === t).length}</i>
                    </div>
                  ) : null}
                  <Renglon
                    p={p}
                    props={props}
                    resaltarDias={porEstancia ? "estancia" : undefined}
                  />
                </Fragment>
              );
            })
          ) : (
            <div className="qx-qempty">Nadie listo.</div>
          )}
        </div>
        {detenidos.length ? (
          <>
            <div className="qx-q3sec">
              <Icono nombre="candado" />
              Detenidos · {detenidos.length}
            </div>
            {detenidos.map((p) => (
              <Renglon key={p.id} p={p} props={props} detenido />
            ))}
          </>
        ) : null}
      </>
    );
  } else if (pestana === "externa") {
    const L = vistaDeCola("externa", props);
    const porInc = props.ordenExterna.modo === "incapacidad";
    let sinVisto = false;
    lista = (
      <div data-cola-lista="externa">
        {L.length ? (
          L.map((p) => {
            const cab = porInc && !p.incapacidad && !sinVisto ? (sinVisto = true) : false;
            return (
              <Fragment key={p.id}>
                {cab ? (
                  <div className="qx-qgh">
                    Sin incapacidad <i>{L.filter((x) => !x.incapacidad).length}</i>
                  </div>
                ) : null}
                <Renglon
                  p={p}
                  props={props}
                  resaltarDias={
                    porInc
                      ? "incapacidad"
                      : props.ordenExterna.modo === "espera"
                        ? "espera"
                        : undefined
                  }
                />
              </Fragment>
            );
          })
        ) : (
          <div className="qx-qempty">Nadie con esa incapacidad.</div>
        )}
      </div>
    );
  } else {
    lista = colas.suspendidas.length ? (
      colas.suspendidas.map((p) => <Renglon key={p.id} p={p} props={props} />)
    ) : (
      <div className="qx-qempty">Sin suspendidas.</div>
    );
  }

  const op = props.ordenPiso;
  const oe = props.ordenExterna;
  const ninguno = !props.filtro.RT && !props.filtro.EG;
  return (
    <aside className="qx-cola" aria-label="Por programar">
      <div className="qx-qh">
        <div className="qx-qh2">
          <h2>Por programar</h2>
          {mano && ctx.puedeProgramar ? (
            <button
              type="button"
              className="text-pie font-semibold text-acento"
              onClick={() => props.alVolverSugerido(pestana as "piso" | "externa")}
            >
              Volver al sugerido
            </button>
          ) : null}
          {props.alOcultar ? (
            <button
              type="button"
              className="qx-cnb qy-ocultar"
              onClick={props.alOcultar}
              aria-label="Ocultar «Por programar»"
              data-pista="Ocultar"
              data-ocultar-cajon=""
            >
              <Icono nombre="cruz" tamano={15} />
            </button>
          ) : null}
        </div>
        <div className="qx-tabs" role="group" aria-label="Cola">
          {(
            [
              ["piso", "Piso", colas.piso.length],
              ["externa", "Externa", colas.externa.length],
              ["suspendidas", "Suspendidas", colas.suspendidas.length],
            ] as const
          ).map(([k, t, n]) => (
            <button
              key={k}
              type="button"
              aria-pressed={pestana === k}
              onClick={() => props.alCambiarPestana(k)}
            >
              {t}
              <i>{n}</i>
            </button>
          ))}
        </div>
        {pestana === "externa" ? (
          <div className="qx-qo" role="group" aria-label="Filtrar por incapacidad">
            <span className="qx-qo-l">Incapacidad</span>
            {(
              [
                ["RT", "Riesgo de trabajo"],
                ["EG", "Enfermedad general"],
              ] as const
            ).map(([t, n]) => (
              <button
                key={t}
                type="button"
                className="qx-qfi"
                data-tipo={t}
                aria-pressed={props.filtro[t]}
                aria-label={`${n}: ${cuenta(t)}`}
                data-pista={n}
                onClick={() => props.alCambiarFiltro({ ...props.filtro, [t]: !props.filtro[t] })}
              >
                <i className="qx-punto" />
                {t} <i>{cuenta(t)}</i>
              </button>
            ))}
            {ninguno ? null : (
              <span className="qx-qo-n">
                {vistaDeCola("externa", props).length} de {colas.externa.length}
              </span>
            )}
          </div>
        ) : null}
        {pestana === "piso" ? (
          <div className="qx-qseg" role="group" aria-label="Ordenar la cola">
            <button
              type="button"
              aria-pressed={op.modo === "sugerido"}
              onClick={() => props.alCambiarOrdenPiso({ modo: "sugerido" })}
            >
              {props.acomodo.piso ? "A mano" : "Sugerido"}
            </button>
            <BotonOrden
              activo={op.modo === "estancia"}
              sentido={op.modo === "estancia" ? op.sentido : 1}
              etiqueta="Estancia"
              descripcion={["de más a menos días de estancia", "de menos a más días de estancia"]}
              alTocar={() =>
                props.alCambiarOrdenPiso({
                  modo: "estancia",
                  sentido: op.modo === "estancia" ? (-op.sentido as Sentido) : 1,
                })
              }
            />
          </div>
        ) : null}
        {pestana === "externa" ? (
          <div className="qx-qseg" role="group" aria-label="Ordenar la cola">
            <button
              type="button"
              aria-pressed={oe.modo === "sugerido"}
              onClick={() => props.alCambiarOrdenExterna({ modo: "sugerido" })}
            >
              {props.acomodo.externa ? "A mano" : "Sugerido"}
            </button>
            <BotonOrden
              activo={oe.modo === "incapacidad"}
              sentido={oe.modo === "incapacidad" ? oe.sentido : 1}
              etiqueta="Incapacidad"
              descripcion={[
                "de más a menos días de incapacidad; sin incapacidad al final",
                "de menos a más días de incapacidad; sin incapacidad al final",
              ]}
              alTocar={() =>
                props.alCambiarOrdenExterna({
                  modo: "incapacidad",
                  sentido: oe.modo === "incapacidad" ? (-oe.sentido as Sentido) : 1,
                })
              }
            />
            <BotonOrden
              activo={oe.modo === "espera"}
              sentido={oe.modo === "espera" ? oe.sentido : 1}
              etiqueta="Espera"
              descripcion={[
                "tiempo esperando fecha, de más a menos",
                "tiempo esperando fecha, de menos a más",
              ]}
              alTocar={() =>
                props.alCambiarOrdenExterna({
                  modo: "espera",
                  sentido: oe.modo === "espera" ? (-oe.sentido as Sentido) : 1,
                })
              }
            />
          </div>
        ) : null}
        {props.pie ? <p className="qy-pie">{props.pie}</p> : null}
      </div>
      <Desplazable
        altoMaximo={props.altoLista}
        className="min-h-0 flex-1"
        claseInterior="qx-qsc"
        datos={{ "data-cola-scroll": "" }}
      >
        {lista}
      </Desplazable>
    </aside>
  );
}
