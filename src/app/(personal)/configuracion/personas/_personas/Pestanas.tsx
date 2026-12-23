import { clases, EnlaceTransicion } from "@/componentes/ui";
import { PESTANAS_PERSONAS, type ClavePestanaPersonas } from "@/lib/navegacion/configuracion";

/**
 * Las pestañas de Personas y acceso (decisión de Ángel: una por tipo de persona). En el teléfono
 * van en dos renglones de tres, todas enteras a la vista (una tira deslizable dejaba una a medias
 * en el borde y parecía texto cortado); desde tableta, una sola tira. «Solicitudes» lleva el
 * número de quienes esperan.
 */
export function PestanasPersonas({
  actual,
  esperan,
  className,
}: {
  actual: ClavePestanaPersonas;
  /** Personas que esperan autorización (la insignia de «Solicitudes»); 0 sin insignia. */
  esperan: number;
  className?: string;
}) {
  return (
    <nav aria-label="Tipos de persona" className={clases("min-w-0", className)}>
      <div
        data-pestanas-personas=""
        className="grid max-w-full grid-cols-3 gap-0.5 rounded-[10px] bg-relleno p-0.5 md:flex md:w-fit"
      >
        {PESTANAS_PERSONAS.map((p) => {
          const esta = p.clave === actual;
          return (
            <EnlaceTransicion
              key={p.clave}
              href={p.href}
              transicion="pestana"
              aria-current={esta ? "page" : undefined}
              data-pestana={p.clave}
              className={clases(
                "relative inline-flex min-h-10 min-w-0 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg px-1.5 py-1 text-center text-[0.8125rem]/[1.15] text-texto md:min-h-8 md:shrink-0 md:flex-nowrap md:px-3.5 md:py-0 md:text-subencabezado md:whitespace-nowrap transition-[background-color,box-shadow] duration-(--duracion-corta) active:opacity-60 motion-reduce:transition-none",
                esta
                  ? "bg-superficie font-semibold shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)]"
                  : "font-medium",
              )}
            >
              {p.etiqueta}
              {p.clave === "solicitudes" && esperan > 0 ? (
                <span
                  data-insignia-solicitudes=""
                  aria-label={`${esperan} ${esperan === 1 ? "espera" : "esperan"}`}
                  className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rojo px-[5px] text-[0.6875rem] font-bold text-sobre-rojo tabular-nums"
                >
                  {esperan}
                </span>
              ) : null}
            </EnlaceTransicion>
          );
        })}
      </div>
    </nav>
  );
}
