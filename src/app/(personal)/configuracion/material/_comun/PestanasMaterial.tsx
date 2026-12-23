import { clases, EnlaceTransicion } from "@/componentes/ui";
import { GRUPOS_MATERIAL, type ClaveGrupoMaterial } from "@/lib/navegacion/configuracion";

/** Nombre corto de cada sección en la tira (el completo es el título de su pantalla). */
const CORTO: Record<ClaveGrupoMaterial, string> = {
  proveedores: "Proveedores",
  claves: "Catálogo",
  sistemas: "Sistemas",
};

/**
 * De una sección de Material a otra sin volver al inicio (maqueta material-completo.html, arriba a
 * la derecha). Desde tableta; en el teléfono, «‹ Material» vuelve a las tres entradas.
 */
export function PestanasMaterial({ actual }: { actual: ClaveGrupoMaterial }) {
  return (
    <nav aria-label="Secciones de Material" className="hidden md:block">
      <div className="flex w-fit gap-0.5 rounded-[10px] bg-relleno p-0.5">
        {GRUPOS_MATERIAL.map((g) => {
          const esta = g.clave === actual;
          return (
            <EnlaceTransicion
              key={g.clave}
              href={g.href}
              transicion="pestana"
              aria-current={esta ? "page" : undefined}
              className={clases(
                "inline-flex min-h-8 items-center rounded-lg px-3.5 text-subencabezado whitespace-nowrap text-texto transition-[background-color,box-shadow] duration-(--duracion-corta) active:opacity-60 motion-reduce:transition-none focus-visible:outline-3 focus-visible:outline-foco",
                esta
                  ? "bg-superficie font-semibold dark:bg-[#636366] shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)]"
                  : "font-medium",
              )}
            >
              {CORTO[g.clave]}
            </EnlaceTransicion>
          );
        })}
      </div>
    </nav>
  );
}
