"use client";

import { useId, useState, type ReactNode } from "react";
import { clases, EnlaceTransicion, Icono, IconoRecuadro } from "@/componentes/ui";
import {
  DECISIONES_VISIBLES,
  partirDecisiones,
  type BloqueDecision,
  type ItemDecision,
} from "@/lib/dominio/calendario-servicio/decision";

const BLOQUE: Record<BloqueDecision, { nombre: string; color: string }> = {
  piso: { nombre: "Piso", color: "var(--color-sistema-azul)" },
  quirofano: { nombre: "Quirófano", color: "var(--color-sistema-rosa)" },
  administrativo: { nombre: "Administrativo", color: "var(--color-sistema-turquesa)" },
};

/**
 * «Pide tu decisión»: una sola lista que cruza bloques, lo vencido primero (barra roja), lo de hoy
 * después (naranja). Se ven las primeras y «Ver N más». Cada renglón tiene UNA acción: lleva a la
 * pantalla que lo resuelve o abre debajo su panel (la entrega, los avisos de acceso, las altas).
 */
export function PideTuDecision({
  items,
  paneles,
}: {
  items: ItemDecision[];
  /** Panel por tipo de renglón («entrega», «accesos», «altas»). */
  paneles: Partial<Record<string, ReactNode>>;
}) {
  const [todas, setTodas] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const id = useId();
  const { visibles, resto } = partirDecisiones(items, todas);
  return (
    <section
      id="pide-tu-decision"
      aria-label="Pide tu decisión"
      data-pide-decision=""
      className="esquina-continua @container min-w-0 scroll-mt-4 overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta md:rounded-[14px]"
    >
      <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
        <IconoRecuadro
          icono="atencion"
          color="rojo"
          className="size-[26px]! rounded-[8px]! [&_svg]:size-[15px]"
        />
        <h2 className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[1rem] font-bold tracking-[-0.025em] text-texto">
          Pide tu decisión
          {items.length ? (
            <span className="rounded-[10px] bg-rojo px-[7px] py-px text-[0.78125rem] font-bold tracking-normal text-sobre-rojo tabular-nums">
              {items.length}
            </span>
          ) : null}
        </h2>
        {items.length ? (
          <span className="text-[0.78125rem] font-medium text-texto-terciario">
            lo vencido, primero
          </span>
        ) : null}
      </div>
      {items.length ? (
        <ul role="list" className="list-none pl-0">
          {visibles.map((d) => {
            const panel = "panel" in (d.accion ?? {}) ? paneles[d.tipo] : null;
            const activo = abierto === d.clave;
            return (
              <li
                key={d.clave}
                data-decision={d.tipo}
                data-tono={d.tono}
                className="border-t border-separador"
              >
                <div className="grid grid-cols-[4px_minmax(0,1fr)] items-start gap-x-2.5 py-2 pr-3.5 pl-2.5 @min-[440px]:grid-cols-[4px_minmax(0,1fr)_auto]">
                  <span
                    aria-hidden="true"
                    className={clases(
                      "self-stretch rounded-[2px]",
                      d.tono === "vencido"
                        ? "bg-rojo"
                        : d.tono === "hoy"
                          ? "bg-naranja"
                          : "bg-relleno-fuerte",
                    )}
                  />
                  <span className="flex min-w-0 flex-col gap-px">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="inline-flex items-center gap-[5px] text-[0.71875rem] font-semibold whitespace-nowrap text-texto-secundario">
                        <i
                          aria-hidden="true"
                          className="inline-block size-2 rounded-[3px]"
                          style={{ background: BLOQUE[d.bloque].color }}
                        />
                        {BLOQUE[d.bloque].nombre}
                      </span>
                      {d.cuando ? (
                        <span
                          className={clases(
                            "text-[0.71875rem] tabular-nums",
                            d.tono === "vencido"
                              ? "font-semibold text-rojo-texto"
                              : "text-texto-terciario",
                          )}
                        >
                          {d.cuando}
                        </span>
                      ) : null}
                    </span>
                    <b className="text-[0.90625rem]/[1.25] font-semibold tracking-[-0.02em] text-texto">
                      {d.titulo}
                    </b>
                    <span className="text-[0.78125rem]/[1.35] [overflow-wrap:anywhere] text-texto-secundario">
                      {d.detalle}
                    </span>
                  </span>
                  {d.accion ? (
                    <span className="col-start-2 mt-[5px] flex flex-wrap gap-1.5 @min-[440px]:col-start-3 @min-[440px]:row-start-1 @min-[440px]:mt-0 @min-[440px]:self-center">
                      {"href" in d.accion ? (
                        <EnlaceTransicion
                          href={d.accion.href}
                          transicion="avanzar"
                          {...(d.tipo === "valoracion" ? { "data-decision-jefe": "decidir" } : {})}
                          className="boton-resorte inline-flex min-h-[30px] items-center rounded-full bg-acento-suave px-3 text-[0.78125rem] font-semibold whitespace-nowrap text-acento"
                        >
                          {d.accion.texto}
                        </EnlaceTransicion>
                      ) : panel ? (
                        <button
                          type="button"
                          aria-expanded={activo}
                          aria-controls={`${id}-${d.clave}`}
                          // «Revisar» solo no dice qué: el nombre lleva el renglón («Revisar:
                          // 1 aviso de acceso»), empezando por el texto visible.
                          aria-label={`${d.accion.texto}: ${d.titulo}`}
                          onClick={() => setAbierto(activo ? null : d.clave)}
                          className="boton-resorte inline-flex min-h-[30px] items-center gap-1 rounded-full bg-acento-suave px-3 text-[0.78125rem] font-semibold whitespace-nowrap text-acento"
                        >
                          {d.accion.texto}
                          <Icono
                            nombre={activo ? "chevron-arriba" : "chevron-abajo"}
                            tamano={12}
                            grosor={2.6}
                          />
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
                {panel && activo ? (
                  <div
                    id={`${id}-${d.clave}`}
                    role="region"
                    aria-label={d.titulo}
                    data-panel-decision={d.tipo}
                    className="px-3.5 pb-2.5"
                  >
                    {panel}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-center gap-2 border-t border-separador px-3.5 py-3 text-[0.84375rem] text-texto-secundario">
          <Icono nombre="cheque" tamano={14} grosor={2.4} />
          Nada espera tu decisión.
        </p>
      )}
      {items.length > DECISIONES_VISIBLES ? (
        <button
          type="button"
          data-ver-mas=""
          aria-expanded={todas}
          onClick={() => setTodas(!todas)}
          className="flex min-h-10 w-full items-center justify-center gap-1 border-t border-separador text-[0.875rem] font-semibold text-acento active:bg-relleno"
        >
          {todas ? "Ver menos" : `Ver ${resto} más`}
          <Icono nombre={todas ? "chevron-arriba" : "chevron-abajo"} tamano={14} grosor={2.6} />
        </button>
      ) : null}
    </section>
  );
}
