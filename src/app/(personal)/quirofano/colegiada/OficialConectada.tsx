"use client";

import { ProgramacionOficial } from "@/componentes/quirofano/mesa/oficial/ProgramacionOficial";
import type { CargaOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { useQuirofanoEnVivo } from "../_mi-servicio/enVivo";

/** La programación oficial, al día cuando otro cambia algo de esos días (como la mesa). */
export function OficialConectada({
  carga,
  rutaMesa,
  yo,
}: {
  carga: CargaOficial;
  rutaMesa: string;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo: string | null;
}) {
  useQuirofanoEnVivo(carga.huella, carga.desde, carga.hasta, yo, {
    pantalla: "oficial",
    enPantalla: carga,
  });
  return <ProgramacionOficial lectura={carga.lectura} rutaMesa={rutaMesa} />;
}
