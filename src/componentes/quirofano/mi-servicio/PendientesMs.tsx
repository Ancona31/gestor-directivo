"use client";

import { BotonSinCierre } from "@/app/(personal)/quirofano/_mi-servicio/BotonesBarra";
import { BotonFaltaUsado } from "./FaltaUsadoMs";
import type { AvisosMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { BotonSinCodigo } from "../SinCodigo";

/** Las pastillas «Falta material usado», «N sin código» y «N sin cierre» de la barra (nada si no hay). */
export function PendientesMs({
  avisos,
  zona,
  alGuardar,
}: {
  avisos: AvisosMs;
  zona: string;
  /** Se completó el material usado de una. */
  alGuardar: () => void;
}) {
  return (
    <>
      <BotonFaltaUsado lista={avisos.faltaUsado} alGuardar={alGuardar} />
      <BotonSinCodigo lista={avisos.sinCodigo} zona={zona} />
      <BotonSinCierre lista={avisos.sinCierre} zona={zona} />
    </>
  );
}
