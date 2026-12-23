"use client";

import { BotonSinCierre } from "@/app/(personal)/quirofano/_mi-servicio/BotonesBarra";
import type { AvisosMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { BotonSinCodigo } from "../SinCodigo";

/** Las pastillas «N sin código» y «N sin cierre» de la barra (nada si no hay). */
export function PendientesMs({ avisos, zona }: { avisos: AvisosMs; zona: string }) {
  return (
    <>
      <BotonSinCodigo lista={avisos.sinCodigo} />
      <BotonSinCierre lista={avisos.sinCierre} zona={zona} />
    </>
  );
}
