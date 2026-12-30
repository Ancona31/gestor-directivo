"use client";

import { useLayoutEffect, type MouseEvent } from "react";
import { clases, EnlaceTransicion, Icono, IconoRecuadro } from "@/componentes/ui";
import {
  comoVaElPrioritario,
  prioritarioEnUnaLinea,
  quePrioritario,
  rotuloPacientes,
  textoPacientes,
  textoPrioritarios,
  type EntradaDePendientes,
} from "@/lib/dominio/hoy/entrada";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { usePiso } from "../_piso/contexto";
import {
  BotonesPrioritario,
  FranjaEntregaPedida,
  useAccionesPrioritario,
  useCambioDePrioritarios,
  useCambiosPrioritarios,
} from "../_piso/Prioritarios";
import { BajoElDedo, type Cambios } from "../_piso/recien-movido";
import { TARJETA } from "./piezas-hoy";

/**
 * La entrada a «Pendientes», lo primero del Resumen de piso (maqueta aprobada por Ángel, 30 dic;
 * docs/especificacion/entrada-de-piso.md): cuántos pacientes tienen pendientes y cuántos prioritarios
 * faltan. Residentes, en grande y con el prioritario del jefe ahí mismo («Hecho» o «Voy yo», con los
 * frenos de «Pendientes» contra el toque que ya venía); el jefe y los médicos de base, en dos líneas.
 */
interface Props {
  entrada: EntradaDePendientes;
  lectura: LecturaPrioritarios;
  ahora: string;
  alAbrirFicha: (estanciaId: string, pendienteId?: string) => void;
  /** El jefe no entrega la guardia. */
  soloLectura: boolean;
}

/** La tarjeta recorta lo que se sale: el contorno del foco va por dentro. */
const FOCO_ADENTRO =
  "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco";

export function EntradaPendientes(props: Props) {
  const { activos, entregaPedida: pedida } = props.lectura;
  const { cambios, alOcuparse } = useCambiosPrioritarios(activos, pedida?.pedidaEn);
  return (
    <BajoElDedo cambios={cambios} className="contents">
      {props.entrada.enGrande ? (
        <EnGrande {...props} cambios={cambios} alOcuparse={alOcuparse} />
      ) : (
        <EnDosLineas {...props} />
      )}
      {pedida ? (
        <FranjaEntregaPedida pedida={pedida} ahora={props.ahora} soloLectura={props.soloLectura} />
      ) : null}
    </BajoElDedo>
  );
}

function EnGrande({
  entrada: e,
  lectura,
  ahora,
  alAbrirFicha: abrir,
  cambios,
  alOcuparse,
}: Props & { cambios: Cambios; alOcuparse: (ocupado: boolean) => void }) {
  const { oculto } = usePiso();
  const { ajeno, propio } = useCambioDePrioritarios(
    lectura.activos.filter((p) => !oculto(p.pendienteId)),
    cambios,
  );
  const recorrida = () => ajeno() || propio();
  const alAbrirFicha: Props["alAbrirFicha"] = (...a) => {
    if (!recorrida()) abrir(...a);
  };
  const acciones = useAccionesPrioritario(alAbrirFicha, false, () => !recorrida());
  const { ocupado } = acciones;
  useLayoutEffect(() => alOcuparse(ocupado), [alOcuparse, ocupado]);
  // Al completar el último prioritario, «Ir a Pendientes» sube a donde estaba «Hecho».
  const siNoSeRecorrio = (ev: MouseEvent) => {
    if (recorrida()) ev.preventDefault();
  };
  const m = e.muestra;
  return (
    <section
      data-entrada-pendientes={e.pacientes}
      aria-labelledby="titulo-entrada"
      className={clases(
        TARJETA,
        "flex flex-col gap-3.5 p-4 @min-[840px]:flex-row @min-[840px]:items-center @min-[840px]:gap-6 @min-[840px]:px-5",
      )}
    >
      {e.pacientes ? (
        <h2 id="titulo-entrada" className="flex shrink-0 items-center gap-3.5 text-texto">
          <span className="font-redondeada text-[4rem] leading-none font-bold tracking-[-0.03em] tabular-nums">
            {e.pacientes}
          </span>{" "}
          <span className="max-w-[9.5rem] text-titulo-2 @min-[840px]:max-w-[11.875rem]">
            {rotuloPacientes(e.pacientes)}
          </span>
        </h2>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3.5 py-1">
          <IconoRecuadro
            icono="cheque"
            color="verde"
            className="size-11! rounded-[12px]! [&_svg]:size-[26px]"
          />
          <h2 id="titulo-entrada" className="text-titulo-2 text-texto">
            {rotuloPacientes(0)}
          </h2>
        </div>
      )}
      {e.prioritarios ? (
        <div
          // Otro prioritario, otro panel: quien ya venía a tocar el de antes no cae en este.
          key={m?.p.id ?? "sin-marcar"}
          {...(m
            ? {
                "data-franja-prioritarios": m.escalon ? "tarjeta" : "linea",
                ...(m.escalon ? { "data-ahora": "prioritario" } : {}),
              }
            : {})}
          className="esquina-continua min-w-0 overflow-hidden rounded-[16px] bg-rojo-suave @min-[840px]:flex-1"
        >
          <EnlaceTransicion
            href={e.hrefPrioritarios}
            transicion="avanzar"
            data-ver-prioritarios=""
            onClick={siNoSeRecorrio}
            className={clases(
              FOCO_ADENTRO,
              "flex min-h-12 items-center gap-2.5 px-3.5 py-2 text-encabezado text-rojo-texto active:bg-relleno",
            )}
          >
            <Icono nombre="bandera" tamano={18} grosor={2.4} className="shrink-0" />
            <span className="min-w-0 flex-1">{textoPrioritarios(e.prioritarios)}</span>
            <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} className="shrink-0" />
          </EnlaceTransicion>
          {m ? (
            <div className="flex items-start gap-3 px-3.5 pb-3">
              <button
                type="button"
                onClick={() => alAbrirFicha(m.p.estanciaId, m.p.pendienteId)}
                className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left text-texto active:opacity-60"
              >
                <span className="text-subencabezado font-semibold text-pretty">
                  {quePrioritario(m.p)}
                </span>
                <span className="text-pie">{comoVaElPrioritario(m.p, ahora)}</span>
              </button>
              <BotonesPrioritario
                p={m.p}
                boton={m.boton}
                relleno={false}
                acciones={acciones}
                enPanel
              />
            </div>
          ) : null}
        </div>
      ) : e.pacientes ? (
        <p
          data-sin-prioritarios=""
          className="flex items-center gap-2 text-cuerpo text-texto-secundario @min-[840px]:flex-1"
        >
          <Icono nombre="cheque" tamano={18} grosor={2.4} className="shrink-0 text-verde-texto" />
          {textoPrioritarios(0)}
        </p>
      ) : null}
      <EnlaceTransicion
        href={e.hrefTodos}
        transicion="avanzar"
        data-ir-a-pendientes=""
        onClick={siNoSeRecorrio}
        className={clases(
          "boton-resorte inline-flex min-h-[50px] shrink-0 items-center justify-center rounded-full px-6 text-encabezado",
          e.pacientes ? "bg-acento-solido text-sobre-acento" : "bg-acento-suave text-acento",
        )}
      >
        Ir a Pendientes
      </EnlaceTransicion>
      {acciones.hoja}
    </section>
  );
}

const RENGLON = `${FOCO_ADENTRO} flex min-h-[60px] items-center gap-3 px-3.5 py-2.5 active:bg-relleno @min-[640px]:min-h-11 @min-[640px]:py-2`;

function EnDosLineas({ entrada: e, ahora }: Props) {
  return (
    <section
      data-entrada-pendientes={e.pacientes}
      aria-label="Pacientes con pendientes"
      className={clases(TARJETA, "flex flex-col overflow-hidden")}
    >
      <EnlaceTransicion
        href={e.hrefTodos}
        transicion="avanzar"
        data-ir-a-pendientes=""
        className={RENGLON}
      >
        <IconoRecuadro
          icono="cheque"
          color={e.pacientes ? "naranja" : "verde"}
          className="size-7!"
        />
        <span className="flex min-w-0 flex-1 flex-col @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between @min-[640px]:gap-3">
          <span className="text-encabezado text-texto">{textoPacientes(e.pacientes)}</span>{" "}
          <span className="text-subencabezado font-semibold text-acento">Ir a Pendientes</span>
        </span>
        <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} className="shrink-0 text-acento" />
      </EnlaceTransicion>
      {e.prioritarios ? (
        <EnlaceTransicion
          key={e.muestra?.p.id ?? "sin-marcar"}
          href={e.hrefPrioritarios}
          transicion="avanzar"
          data-ver-prioritarios=""
          {...(e.muestra ? { "data-franja-prioritarios": "linea" } : {})}
          className={clases(RENGLON, "bg-rojo-suave")}
        >
          <IconoRecuadro icono="bandera" color="rojo" className="size-7!" />
          <span className="flex min-w-0 flex-1 flex-col @min-[640px]:flex-row @min-[640px]:items-baseline @min-[640px]:gap-2.5">
            <span className="shrink-0 text-encabezado text-rojo-texto">
              {textoPrioritarios(e.prioritarios)}
            </span>{" "}
            {e.muestra ? (
              <span className="min-w-0 text-pie text-texto">
                {prioritarioEnUnaLinea(e.muestra.p, ahora)}
              </span>
            ) : null}
          </span>
          <Icono
            nombre="chevron-derecha"
            tamano={14}
            grosor={2.4}
            className="shrink-0 text-rojo-texto"
          />
        </EnlaceTransicion>
      ) : e.pacientes ? (
        <p
          data-sin-prioritarios=""
          className="pr-3.5 pb-3 pl-[54px] text-pie text-texto-secundario"
        >
          {textoPrioritarios(0)}
        </p>
      ) : null}
    </section>
  );
}
