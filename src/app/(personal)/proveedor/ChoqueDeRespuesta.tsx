"use client";

import { ChoqueDeGuardado } from "@/componentes/ui";
import type { ChoqueDeRespuesta as Escrito } from "@/lib/material/proveedor";

/** Otra persona de su empresa contestó antes lo mismo: qué dijo, quién y cuándo, y cuál se queda. */
export function ChoqueDeRespuesta({
  escrito,
  abierto,
  paciente,
  zona,
  guardando,
  alPoner,
  alJuntar,
  alDejar,
  alCerrar,
}: {
  escrito: Escrito;
  abierto: boolean;
  paciente: string;
  zona: string;
  guardando: boolean;
  alPoner: () => void;
  alJuntar: (nota: string) => void;
  /** Se queda lo de ahora: suelta lo que chocó y cierra. */
  alDejar: () => void;
  /** La X: solo cierra; lo marcado sigue en la pantalla. */
  alCerrar: () => void;
}) {
  const { choque, tuyo, alAbrir, notaJunta } = escrito;
  return (
    <ChoqueDeGuardado
      modo="elegir"
      choque={abierto ? choque : null}
      titulo="Tu empresa ya contestó"
      descripcion={paciente}
      zona={zona}
      tuyo={tuyo}
      alAbrir={alAbrir}
      textoDejar="Dejar lo de ahora"
      textoPoner="Poner lo mío"
      guardando={guardando}
      alPoner={alPoner}
      alJuntar={notaJunta === null ? undefined : () => alJuntar(notaJunta)}
      alDejar={alDejar}
      alCerrar={alCerrar}
    />
  );
}
