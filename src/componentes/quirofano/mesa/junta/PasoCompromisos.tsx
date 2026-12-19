"use client";

import { useMemo, useState } from "react";
import { Icono } from "@/componentes/ui";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import {
  agruparPorResponsable,
  filtrarCompromisos,
  puedeLevantar,
} from "@/lib/dominio/quirofano/mesa/junta";
import type { CirugiaMesa, LecturaMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { ChipServicio } from "../ChipServicio";
import { ContadorCompromisos } from "../compromisos/ContadorCompromisos";
import { useCompromisosMesa } from "../compromisos/contexto";
import { HojaCompromiso } from "../compromisos/HojaCompromiso";
import { FilaCompromiso, FiltroCapsula, GrupoTarjeta, ServicioApoyo } from "../compromisos/piezas";

export interface PropsPasoCompromisos {
  lectura: LecturaMesa;
}

const ORDEN_TURNO: Record<TurnoMesa["turno"], number> = { matutino: 0, vespertino: 1, nocturno: 2 };

/**
 * Paso 4 del orden del día (maqueta v6, captura 03b): el resumen de los compromisos nuevos de esta
 * junta por servicio responsable (cápsulas con contador que filtran) y las cirugías de la semana con
 * su «+» para levantar uno (y su número de compromisos). «+ General» para uno sin cirugía.
 */
export function PasoCompromisos({ lectura }: PropsPasoCompromisos) {
  const { actuales, cargado, porCirugia } = useCompromisosMesa(lectura);
  const [resp, setResp] = useState<string | null>(null);
  const [hoja, setHoja] = useState<{ cirugia: CirugiaMesa | null } | null>(null);
  const porId = useMemo(
    () => new Map(lectura.servicios.map((s) => [s.id, s])),
    [lectura.servicios],
  );
  const salas = useMemo(() => new Map(lectura.salas.map((s) => [s.id, s])), [lectura.salas]);
  const puede = puedeLevantar(lectura);

  const grupos = agruparPorResponsable(actuales, lectura.servicios);
  const lista = agruparPorResponsable(
    filtrarCompromisos(actuales, { responsable: resp }),
    lectura.servicios,
  );
  const cirugias = useMemo(
    () =>
      lectura.turnos
        .flatMap((t) =>
          t.espacios.flatMap((e) => (e.cirugia ? [{ t, e: e.espacio, c: e.cirugia }] : [])),
        )
        .sort(
          (a, b) =>
            a.t.fecha.localeCompare(b.t.fecha) ||
            (salas.get(a.t.salaId)?.orden ?? 0) - (salas.get(b.t.salaId)?.orden ?? 0) ||
            ORDEN_TURNO[a.t.turno] - ORDEN_TURNO[b.t.turno] ||
            a.e - b.e,
        ),
    [lectura.turnos, salas],
  );

  return (
    <div className="flex flex-col gap-4" data-paso-compromisos="">
      <header className="flex flex-col gap-0.5">
        <h2 className="text-titulo-3">Compromisos</h2>
        <p className="text-pie text-texto-secundario">
          {actuales.length} en esta junta{puede ? " · toca «+» en una cirugía" : ""}
        </p>
      </header>

      {grupos.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Por servicio responsable">
          {grupos.map((g) => (
            <FiltroCapsula
              key={g.servicioId}
              activo={resp === g.servicioId}
              cuenta={g.compromisos.length}
              alTocar={() => setResp((x) => (x === g.servicioId ? null : g.servicioId))}
            >
              <ServicioApoyo servicio={g.servicio} tamano={15} />
            </FiltroCapsula>
          ))}
        </div>
      ) : null}

      {!cargado ? (
        <p className="text-pie text-texto-terciario">Cargando…</p>
      ) : lista.length ? (
        lista.map((g) => (
          <section key={g.servicioId} className="flex flex-col gap-1.5">
            <h3 className="px-1 text-pie font-semibold text-texto-secundario">
              <ServicioApoyo servicio={g.servicio} tamano={15} />
            </h3>
            <GrupoTarjeta>
              {g.compromisos.map((k) => (
                <FilaCompromiso key={k.id} k={k} servicios={porId} />
              ))}
            </GrupoTarjeta>
          </section>
        ))
      ) : (
        <p className="text-pie text-texto-terciario">Aún no hay compromisos en esta junta.</p>
      )}

      <section className="flex flex-col gap-1.5" data-cirugias-con-espacio="">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 className="text-pie font-semibold text-texto-secundario">Cirugías con espacio</h3>
          {puede ? (
            <button
              type="button"
              onClick={() => setHoja({ cirugia: null })}
              className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-pie font-semibold text-acento active:opacity-60"
              data-compromiso-general=""
            >
              <Icono nombre="mas" tamano={15} grosor={2.4} />
              General
            </button>
          ) : null}
        </div>
        {cirugias.length ? (
          <GrupoTarjeta>
            {cirugias.map(({ t, c }) => {
              const s = porId.get(c.servicioHospitalId);
              const sala = salas.get(t.salaId);
              return (
                <div
                  key={c.programacionId}
                  className="flex items-center gap-2 px-3 py-2 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]"
                  data-cirugia={c.programacionId}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-1.5 text-pie font-semibold">
                      {s ? (
                        <span className="shrink-0">
                          <ChipServicio servicio={s} tamano="semana" />
                        </span>
                      ) : null}
                      {c.paciente.iniciales}
                      {c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}
                      <ContadorCompromisos
                        n={porCirugia.get(c.programacionId) ?? 0}
                        variante="lista"
                      />
                    </span>
                    <span className="text-leyenda text-texto-secundario [overflow-wrap:anywhere]">
                      {c.codigo ? <b className="mr-1 font-semibold">{c.codigo}</b> : null}
                      {c.complemento}
                    </span>
                    <span className="text-leyenda text-texto-terciario">
                      {lugarTexto(
                        sala?.nombre ?? "Sala",
                        t.fecha,
                        t.turno,
                        t.jornada,
                        null,
                        false,
                        c.turnoCompleto,
                      )}
                    </span>
                  </span>
                  {puede ? (
                    <button
                      type="button"
                      onClick={() => setHoja({ cirugia: c })}
                      aria-label="Nuevo compromiso para esta cirugía"
                      data-pista="Nuevo compromiso"
                      data-mas-compromiso={c.programacionId}
                      className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-acento-suave text-acento active:scale-[0.94]"
                    >
                      <Icono nombre="mas" tamano={18} grosor={2.4} />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </GrupoTarjeta>
        ) : (
          <p className="px-1 text-pie text-texto-terciario">Ninguna cirugía tiene lugar aún.</p>
        )}
      </section>

      {hoja ? (
        <HojaCompromiso cirugia={hoja.cirugia} lectura={lectura} alCerrar={() => setHoja(null)} />
      ) : null}
    </div>
  );
}
