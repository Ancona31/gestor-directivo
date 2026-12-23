"use client";

import { HojaAcciones } from "@/componentes/ui";
import { MOTIVOS_SIN_ESTUDIO, type MotivoSinEstudio } from "@/lib/dominio/censo/estudios-de-imagen";

/** «¿Ingresa sin estudio?»: el motivo de un toque (1129), igual en el ingreso y al completarlo. */
export function HojaSinEstudio({
  abierto,
  alCerrar,
  alElegir,
}: {
  abierto: boolean;
  alCerrar: () => void;
  alElegir: (motivo: MotivoSinEstudio) => void;
}) {
  return (
    <HojaAcciones
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="¿Ingresa sin estudio?"
      mensaje="Es excepcional. Queda el pendiente «Radiografía de la lesión», ligado a este ingreso."
      textoCancelar="Mejor tomo la foto"
      acciones={MOTIVOS_SIN_ESTUDIO.map((m) => ({
        etiqueta: m.titulo,
        alElegir: () => {
          alCerrar();
          alElegir(m.clave);
        },
      }))}
    />
  );
}
