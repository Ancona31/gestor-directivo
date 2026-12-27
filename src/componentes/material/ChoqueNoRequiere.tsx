"use client";

import { ChoqueDeGuardado, useZona } from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";

/** Alguien contestó «Sí requiere» mientras la persona decía «No requiere»: quién, cuándo y cuál queda. */
export function ChoqueNoRequiere({
  choque,
  paciente,
  sinContestar,
  guardando,
  alPoner,
  alCerrar,
}: {
  choque: Choque | null;
  paciente: string;
  /** Al abrir nadie lo había contestado. */
  sinContestar: boolean;
  guardando: boolean;
  alPoner: () => void;
  alCerrar: () => void;
}) {
  const zona = useZona();
  return (
    <ChoqueDeGuardado
      modo="elegir"
      zona={zona}
      choque={choque}
      titulo="Ya contestaron que sí requiere"
      descripcion={`Material · ${paciente}`}
      escribir={(_, valor) => (valor === true ? "Sí requiere" : "No requiere")}
      tuyo="No requiere"
      alAbrir={sinContestar ? "Al abrir estaba sin contestar" : undefined}
      textoDejar="Dejar «Sí requiere»"
      textoPoner="Poner «No requiere»"
      guardando={guardando}
      alPoner={alPoner}
      alCerrar={alCerrar}
    />
  );
}
