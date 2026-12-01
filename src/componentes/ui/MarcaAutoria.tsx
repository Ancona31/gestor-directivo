import { TEXTO_MARCA } from "@/lib/marca";
import { clases } from "./clases";

export type LugarMarca = "lateral" | "contenido" | "entrada";

/**
 * Marca de autoría «a manera de marca de agua» (texto de src/lib/marca.ts). Texto terciario muy
 * tenue, pequeño, sin caja ni ícono; no se selecciona ni responde al toque, pero se lee como
 * texto normal (sin aria-hidden).
 *  - lateral: al fondo de la barra lateral de escritorio, debajo de la persona.
 *  - contenido: al final del contenido en el teléfono (el marco le cede su alto del relleno
 *    inferior, así que no agrega desplazamiento); se oculta desde 768 px.
 *  - entrada: al pie de las pantallas de entrada, centrada y sobre la zona segura inferior. Sube
 *    sobre el relleno inferior de la pantalla (todas dejan al menos 1.5 rem de aire abajo) para no
 *    agregar desplazamiento.
 */
export function MarcaAutoria({ lugar, className }: { lugar: LugarMarca; className?: string }) {
  const base =
    "pointer-events-none text-center text-[0.6875rem]/[0.875rem] tracking-[0.01em] text-texto-terciario/70 select-none";
  if (lugar === "lateral") {
    return (
      <p
        data-marca-autoria
        translate="no"
        className={clases(base, "texto-sobre-vidrio truncate px-2 pt-1.5", className)}
      >
        {TEXTO_MARCA}
      </p>
    );
  }
  return (
    <footer
      data-marca-autoria
      translate="no"
      className={clases(
        base,
        "flex shrink-0 items-center justify-center px-4",
        lugar === "contenido"
          ? "h-7 md:hidden"
          : "-mt-7 pt-0.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {TEXTO_MARCA}
    </footer>
  );
}
