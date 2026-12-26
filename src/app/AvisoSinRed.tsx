"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useLugarArriba } from "@/componentes/ui/useLugarArriba";
import { alCambiarLaRed, cuidarLecturas, sinRed } from "@/lib/navegacion/sin-red";

/**
 * Sin red, la app no sale de la pantalla (sin-red.ts) y lo dice en una cápsula, también encima de la
 * hoja abierta. Se quita sola al volver la red.
 */
export function AvisoSinRed() {
  const visible = useSyncExternalStore(alCambiarLaRed, sinRed, () => false);
  const lugar = useLugarArriba(visible);
  const router = useRouter();
  useEffect(() => cuidarLecturas(() => startTransition(() => router.refresh())), [router]);
  // La cubierta de la sesión lo dice con sus palabras.
  if (!lugar || lugar.matches("[data-cubierta-sesion]")) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--zona-superior)+0.75rem)] z-[60] flex justify-center px-4">
      <p
        role="status"
        data-sin-red=""
        className="vidrio vidrio-menu texto-sobre-vidrio flex items-center gap-1.5 rounded-full px-3 py-1 text-leyenda text-texto-secundario"
      >
        <i aria-hidden="true" className="size-1.5 rounded-full bg-naranja" />
        Sin conexión. Sigues en esta pantalla.
      </p>
    </div>,
    lugar,
  );
}
