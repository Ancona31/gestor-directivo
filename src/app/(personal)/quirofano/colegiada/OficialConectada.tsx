"use client";

import { ProgramacionOficial } from "@/componentes/quirofano/mesa/oficial/ProgramacionOficial";
import type { CargaOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { useQuirofanoEnVivo } from "../_mi-servicio/enVivo";

/** La programación oficial, al día cuando otro cambia algo de esos días (como la mesa). */
export function OficialConectada({ carga, rutaMesa }: { carga: CargaOficial; rutaMesa: string }) {
  useQuirofanoEnVivo(carga.huella, carga.desde, carga.hasta);
  return <ProgramacionOficial lectura={carga.lectura} rutaMesa={rutaMesa} />;
}
