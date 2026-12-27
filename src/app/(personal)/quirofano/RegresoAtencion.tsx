import { clases, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { ColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { RUTA_ATENCION } from "@/lib/navegacion/bloques";

/**
 * `?regreso=<cirugía o estancia>`: el jefe llegó desde «Atención a pacientes» a programar a ese paciente. Mientras siga por
 * programar, un botón para volver; al programarlo o salir de aquí, se quita solo (en el teléfono, cuando se relee la página). Va encima de «Colocar a …».
 */
export function RegresoAtencion({ de, cola }: { de: unknown; cola: ColaMs }) {
  const sigue = [...cola.piso, ...cola.externa, ...cola.suspendidas].some((x) => x.ref.id === de);
  if (!sigue) return null;
  return (
    <EnlaceTransicion
      href={RUTA_ATENCION}
      transicion="volver"
      className={clases(
        "vidrio fixed bottom-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] left-1/2 z-30 flex min-h-11 -translate-x-1/2",
        "items-center gap-1.5 rounded-full px-4 text-cuerpo font-semibold whitespace-nowrap text-acento-texto",
        "max-md:bottom-[calc(env(safe-area-inset-bottom,0px)+14rem)]",
      )}
    >
      <Icono nombre="flecha-izquierda" tamano={17} grosor={2.2} />
      Regresar a Atención a pacientes
    </EnlaceTransicion>
  );
}
