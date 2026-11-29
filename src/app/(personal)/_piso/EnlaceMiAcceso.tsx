import { EnlaceTransicion, Icono } from "@/componentes/ui";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";

/**
 * "Mi acceso" en el teléfono: un botón redondo y discreto en el encabezado (en escritorio está en
 * el bloque de usuario de la barra lateral, por eso aquí se oculta).
 */
export function EnlaceMiAcceso() {
  return (
    <EnlaceTransicion
      href={RUTA_MI_ACCESO}
      aria-label="Mi acceso"
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-9 items-center justify-center rounded-full text-acento after:absolute after:-inset-1 after:content-[''] lg:hidden"
    >
      <Icono nombre="candado" tamano={17} grosor={2.2} />
    </EnlaceTransicion>
  );
}
