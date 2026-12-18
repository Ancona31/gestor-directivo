"use client";

/**
 * Pastilla flotante «Pase de visita · cama 305 · Volver» (propuesta §2.1 y §2.7): al salir del
 * pase hacia el censo, un embudo o cualquier pantalla del piso, un toque regresa a la misma
 * tarjeta. Vive en el marco del personal; no se ve dentro del pase ni fuera del piso. Con la
 * tarjeta del paciente abierta (el censo abre en ella al paciente del pase) se pinta dentro de
 * ella: el modal deja inerte todo lo de atrás.
 */
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { EnlaceTransicion, Icono } from "@/componentes/ui";
import { useTarjetaAbierta } from "@/app/(personal)/_piso/tarjeta-abierta";
import { olvidarRetorno, useRetorno } from "./retorno";

const DEL_PISO = /^\/(hoy|censo)(\/|$)/;

export function PastillaPase() {
  const ruta = usePathname();
  const r = useRetorno();
  const tarjeta = useTarjetaAbierta();
  if (!r || !ruta || ruta.startsWith("/hoy/pase") || !DEL_PISO.test(ruta)) return null;
  const pastilla = (
    <div
      data-pastilla-pase=""
      data-fijo-abajo=""
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)_+_5.25rem)] z-[29] flex justify-center pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:bottom-5 md:pl-(--reserva-barra-lateral)"
    >
      <div className="vidrio vidrio-menu pointer-events-auto flex items-center gap-1 rounded-full py-1 pr-1 pl-3.5 shadow-[0_10px_30px_-12px_var(--sombra-2)]">
        <span className="text-pie text-texto-secundario">
          Pase de visita · <b className="text-texto tabular-nums">{r.cama}</b>
        </span>
        <EnlaceTransicion
          href={r.href}
          className="boton-resorte inline-flex h-8 items-center gap-1 rounded-full bg-acento-solido px-3 text-pie font-semibold text-sobre-acento"
        >
          Volver
        </EnlaceTransicion>
        <button
          type="button"
          aria-label="Quitar el acceso al pase"
          onClick={olvidarRetorno}
          className="boton-resorte inline-flex size-8 items-center justify-center rounded-full text-texto-terciario"
        >
          <Icono nombre="cruz" tamano={13} grosor={2.4} />
        </button>
      </div>
    </div>
  );
  return tarjeta ? createPortal(pastilla, tarjeta) : pastilla;
}
