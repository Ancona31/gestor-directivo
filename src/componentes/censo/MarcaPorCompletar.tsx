import { clases, EnlaceTransicion, Icono } from "@/componentes/ui";
import { listaDeFaltas, textoPorCompletar, type FaltaIngreso } from "@/lib/dominio/censo";

/** La hoja «Completar ingreso» de un paciente. */
export const rutaCompletarIngreso = (estanciaId: string) => `/censo/${estanciaId}/completar`;

/**
 * Marca «Por completar · faltan 4» (Ángel, 23 dic): el ingreso que nació al cerrar la cirugía y al
 * que le faltan datos. Convive con el estado y con el grupo; nada si no falta nada. Con `estanciaId`
 * lleva a completarlo (donde el renglón no es ya un botón).
 */
export function MarcaPorCompletar({
  faltan,
  estanciaId,
  corta = false,
  className,
}: {
  faltan: readonly FaltaIngreso[];
  estanciaId?: string;
  /** «Por completar · 4», para la celda del nombre de la tabla. */
  corta?: boolean;
  className?: string;
}) {
  const texto = textoPorCompletar(faltan);
  if (!texto) return null;
  const clase = clases(
    "inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-naranja-suave px-1.5 text-pie leading-[18px] font-semibold whitespace-nowrap text-naranja-texto",
    className,
  );
  const cuerpo = (
    <>
      <Icono nombre="lista" tamano={11} grosor={2.6} />
      {corta ? `Por completar · ${faltan.length}` : texto}
    </>
  );
  const comun = { "data-marca-por-completar": faltan.length, title: listaDeFaltas(faltan) };
  if (!estanciaId)
    return (
      <span {...comun} className={clase}>
        {cuerpo}
      </span>
    );
  return (
    <EnlaceTransicion
      {...comun}
      href={rutaCompletarIngreso(estanciaId)}
      transicion="presentar"
      className={clases(clase, "relative after:absolute after:-inset-2 after:content-['']")}
    >
      {cuerpo}
      <Icono nombre="chevron-derecha" tamano={10} grosor={2.8} />
    </EnlaceTransicion>
  );
}
