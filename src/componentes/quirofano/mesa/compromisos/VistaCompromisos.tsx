"use client";

import { useMemo, useState } from "react";
import { EstadoVacio, Icono } from "@/componentes/ui";
import {
  agruparPorResponsable,
  contarPor,
  filtrarCompromisos,
  serviciosDeApoyo,
} from "@/lib/dominio/quirofano/mesa/junta";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { IconoServicio } from "../iconos/IconoServicio";
import { BotonCompromiso } from "./BotonCompromiso";
import { useCompromisosMesa } from "./contexto";
import { FilaCompromiso, FiltroCapsula, GrupoTarjeta, ServicioApoyo } from "./piezas";

export interface PropsVistaCompromisos {
  lectura: LecturaMesa;
  /** Tocar un compromiso ligado abre la ficha de su cirugía (la mesa lo conecta). */
  alAbrirCirugia?(programacionId: string): void;
}

const GENERAL = "general";

/**
 * Vista «Compromisos» de la mesa (maqueta v6, captura 02): los de esta junta, con filtro por
 * servicio responsable (cápsulas con contador, el icono del servicio) y por servicio quirúrgico (y
 * «Generales»), agrupados por responsable. El moderador agrega uno «General» desde aquí; los
 * ligados se levantan desde la ficha de cada cirugía. Jefes y apoyo: solo lectura (la base ya les
 * da solo los suyos).
 */
export function VistaCompromisos({ lectura, alAbrirCirugia }: PropsVistaCompromisos) {
  const { actuales, cargado } = useCompromisosMesa(lectura);
  const [resp, setResp] = useState<string | null>(null);
  const [qx, setQx] = useState<string | null>(null);
  const porId = useMemo(
    () => new Map(lectura.servicios.map((s) => [s.id, s])),
    [lectura.servicios],
  );
  const apoyo = serviciosDeApoyo(lectura.servicios);
  // Los responsables: los de apoyo y cualquier otro que tenga compromisos (dejó de responder).
  const responsables = [
    ...apoyo,
    ...[...new Set(actuales.map((k) => k.responsableServicioHospitalId))]
      .filter((id) => !apoyo.some((s) => s.id === id))
      .map((id) => porId.get(id))
      .filter((s) => !!s),
  ];
  const quirurgicos = lectura.servicios.filter((s) => s.opera);

  const generales = actuales.filter((k) => !k.programacionId);
  const base = qx === GENERAL ? generales : filtrarCompromisos(actuales, { quirurgico: qx });
  const lista = filtrarCompromisos(base, { responsable: resp });
  const porResp = contarPor(base, (k) => k.responsableServicioHospitalId);
  const porQx = contarPor(actuales, (k) => k.cirugia?.servicioHospitalId);
  const grupos = agruparPorResponsable(lista, responsables);

  if (lectura.rol === "lector")
    return (
      <EstadoVacio
        icono="candado"
        titulo="Compromisos"
        descripcion="Los ven el moderador, los jefes y los servicios que se comprometen."
      />
    );

  return (
    <div className="flex w-full max-w-[980px] flex-col gap-3 pb-4" data-vista-compromisos="">
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Servicio responsable"
      >
        <FiltroCapsula activo={!resp} cuenta={base.length} alTocar={() => setResp(null)}>
          Todos
        </FiltroCapsula>
        {responsables.map((s) => (
          <FiltroCapsula
            key={s.id}
            activo={resp === s.id}
            cuenta={porResp.get(s.id) ?? 0}
            desactivado={!porResp.get(s.id) && resp !== s.id}
            alTocar={() => setResp((x) => (x === s.id ? null : s.id))}
            datos={{ "data-filtro-responsable": s.abreviatura }}
          >
            <IconoServicio icono={s.icono} tamano={15} etiqueta={s.nombre} className="shrink-0" />
            {s.nombre}
          </FiltroCapsula>
        ))}
      </div>
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Servicio quirúrgico"
      >
        <span className="mr-1 text-leyenda text-texto-terciario">Servicio quirúrgico</span>
        <FiltroCapsula activo={!qx} alTocar={() => setQx(null)}>
          Todos
        </FiltroCapsula>
        {quirurgicos.map((s) => {
          const n = porQx.get(s.id) ?? 0;
          if (!n && qx !== s.id) return null;
          return (
            <FiltroCapsula
              key={s.id}
              activo={qx === s.id}
              cuenta={n}
              alTocar={() => setQx((x) => (x === s.id ? null : s.id))}
              datos={{ "data-filtro-quirurgico": s.abreviatura }}
            >
              <span title={s.nombre}>{s.abreviatura}</span>
            </FiltroCapsula>
          );
        })}
        {generales.length ? (
          <FiltroCapsula
            activo={qx === GENERAL}
            cuenta={generales.length}
            alTocar={() => setQx((x) => (x === GENERAL ? null : GENERAL))}
          >
            Generales
          </FiltroCapsula>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-pie text-texto-secundario">
        <span className="min-w-[12rem] flex-1">
          {lectura.rol === "moderador"
            ? "Los compromisos se levantan desde la ficha de cada cirugía."
            : "Solo lectura · los levanta el moderador."}
        </span>
        {lectura.rol === "moderador" ? <BotonCompromiso cirugia={null} lectura={lectura} /> : null}
      </div>

      {!cargado ? (
        <p className="px-1 text-pie text-texto-terciario">Cargando…</p>
      ) : !lista.length ? (
        <p className="flex items-center gap-2 px-1 py-6 text-subencabezado text-texto-secundario">
          <Icono nombre="cheque" tamano={18} className="text-verde" />
          {actuales.length ? "No hay compromisos con este filtro." : "Aún no hay compromisos."}
        </p>
      ) : (
        grupos.map((g) => (
          <section key={g.servicioId} className="flex flex-col gap-2" data-grupo={g.servicioId}>
            <h3 className="flex flex-wrap items-baseline gap-x-2.5 px-1 pt-1 text-encabezado">
              <ServicioApoyo servicio={g.servicio} tamano={18} />
              <span className="text-pie font-medium text-texto-terciario">
                {g.compromisos.length} {g.compromisos.length === 1 ? "compromiso" : "compromisos"}
              </span>
            </h3>
            <GrupoTarjeta>
              {g.compromisos.map((k) => (
                <FilaCompromiso
                  key={k.id}
                  k={k}
                  servicios={porId}
                  alTocar={
                    alAbrirCirugia && k.programacionId
                      ? () => alAbrirCirugia(k.programacionId as string)
                      : undefined
                  }
                />
              ))}
            </GrupoTarjeta>
          </section>
        ))
      )}
    </div>
  );
}
