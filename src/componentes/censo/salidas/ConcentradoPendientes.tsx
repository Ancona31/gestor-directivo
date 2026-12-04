import { IconoRecuadro } from "@/componentes/ui";
import type { Concentrado } from "@/lib/dominio/entrega";
import { ICONO_GRUPO } from "@/app/(personal)/_piso/formato";
import { TextoCama } from "../TextoCama";

/**
 * Concentrado de pendientes al final de la entrega (ronda del 2 dic, punto 28): por tipo, con su
 * conteo, y dentro cama y nombre de cada paciente («Laboratorios 3 → 305 Pérez, 312 López…»).
 * Solo lectura: los pendientes se resuelven en Hoy en el piso o en la ficha.
 */
export function ConcentradoPendientes({ concentrado }: { concentrado: Concentrado }) {
  return (
    <div data-concentrado="" className="flex flex-col gap-3">
      {concentrado.grupos.map((g) => {
        const i = ICONO_GRUPO[g.grupo];
        // Si dentro del tipo hay pendientes distintos («Pedir labs» y «Actualizar labs»), cada
        // renglón dice cuál; si todos son el mismo, el título basta.
        const distintos = new Set(g.renglones.flatMap((r) => r.textos)).size > 1;
        return (
          <section
            key={g.grupo}
            data-grupo-pendiente={g.grupo}
            aria-label={`${g.etiqueta}: ${g.conteo}`}
            className="esquina-continua overflow-hidden rounded-[20px] bg-superficie shadow-[0_0_0_0.5px_var(--vidrio-canto),0_4px_14px_-10px_var(--sombra-2)]"
          >
            <h4 className="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
              <IconoRecuadro icono={i.icono} color={i.color} />
              <span className="min-w-0 flex-1 text-[17px] font-semibold tracking-[-0.02em] text-texto">
                {g.etiqueta}
              </span>
              <span
                data-conteo=""
                className="min-w-7 rounded-full bg-relleno px-2 py-0.5 text-center text-subencabezado font-bold text-texto tabular-nums"
              >
                {g.conteo}
              </span>
            </h4>
            <ul role="list" className="pl-0">
              {g.renglones.map((r) => (
                <li
                  key={r.estanciaId}
                  data-renglon-pendiente=""
                  className="relative flex items-start gap-3 py-2 pr-3.5 pl-3.5 before:absolute before:top-0 before:right-0 before:left-3.5 before:h-px before:bg-separador before:content-['']"
                >
                  <TextoCama
                    cama={r.cama ?? "—"}
                    className="w-12 shrink-0 pt-px font-bold text-texto tabular-nums"
                    tamanos={{ normal: "text-[15px]", media: "text-[12px]", chica: "text-[10px]" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-5 font-semibold text-texto [overflow-wrap:anywhere]">
                      {r.nombre}
                    </span>
                    {distintos || r.textos.length > 1 ? (
                      <span className="block text-pie text-texto-secundario">
                        {r.textos.join(" · ")}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
