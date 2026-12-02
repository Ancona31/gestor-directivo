import { Icono, clases } from "@/componentes/ui";
import type { GuardiaEn } from "@/lib/datos/guardias";
import { textoAusencia } from "@/lib/dominio/plantilla";

/**
 * Una línea sobria con la guardia de hoy (app.guardia_en, 0174): qué guardia cubre, quiénes la
 * cubren y, si alguien falta por ausencia, quién. El porqué solo lo ve el jefe (o su suplente) y la
 * propia persona; los demás leen «ausente» (la base no les manda el motivo, 0270). Sin rotación
 * configurada no se muestra.
 */
export function LineaGuardia({
  guardia,
  className,
}: {
  guardia: GuardiaEn | null;
  className?: string;
}) {
  const g = guardia?.actual;
  if (!g?.guardia) return null;
  const nombres = g.cubren.map((c) => (c.grado ? `${c.nombre} (${c.grado})` : c.nombre));
  return (
    <p
      data-guardia-hoy={g.guardia.nombre}
      className={clases(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-subencabezado text-texto-secundario",
        className,
      )}
    >
      <Icono nombre="reloj-arena" tamano={16} grosor={2} />
      <span>
        Guardia de hoy: <b className="text-texto">{g.guardia.nombre}</b>
      </span>
      {nombres.length ? (
        <>
          <span aria-hidden="true">·</span>
          <span>{nombres.join(", ")}</span>
        </>
      ) : (
        <>
          <span aria-hidden="true">·</span>
          <span>nadie la cubre</span>
        </>
      )}
      {g.faltan.length ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-naranja-texto">
            Falta{g.faltan.length === 1 ? "" : "n"}:{" "}
            {g.faltan
              .map((f) => `${f.nombre} (${textoAusencia(f.motivo).toLowerCase()})`)
              .join(", ")}
          </span>
        </>
      ) : null}
    </p>
  );
}
