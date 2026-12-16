"use client";

import { Alerta } from "@/componentes/ui";
import { horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";

/** Lo que se soltó encima de qué (las dos cirugías, con su hora para el texto). */
export interface SoltarEncima {
  mueve: { id: string; paciente: string; inicioMin: number };
  sobre: { id: string; paciente: string; inicioMin: number };
}

/**
 * Al soltar una cirugía encima de otra (quirofano-colegiada.md §4; origen §10, «Panel del
 * moderador»): la app pregunta «Intercambiar las dos» o «Recorrer las siguientes»; al terminar nada
 * queda encimado (lo impone la base, todo o nada). El mismo control en el tablero colegiado (el
 * moderador) y en «Mi servicio» (el jefe y su suplente, en sus salas).
 */
export function ElegirAlSoltar({
  encima,
  alIntercambiar,
  alRecorrer,
  alCancelar,
}: {
  encima: SoltarEncima | null;
  alIntercambiar: (e: SoltarEncima) => void;
  alRecorrer: (e: SoltarEncima) => void;
  alCancelar: () => void;
}) {
  return (
    <Alerta
      abierto={!!encima}
      alCerrar={alCancelar}
      titulo="Ese horario está ocupado"
      mensaje={
        encima
          ? `${encima.sobre.paciente} está a las ${horaDeMinuto(encima.sobre.inicioMin)}. Intercambia las dos o pon a ${encima.mueve.paciente} ahí y recorre las siguientes.`
          : undefined
      }
      icono="calendario"
      tonoIcono="naranja"
      acciones={[
        {
          etiqueta: "Intercambiar las dos",
          alElegir: () => encima && alIntercambiar(encima),
        },
        {
          etiqueta: "Recorrer las siguientes",
          alElegir: () => encima && alRecorrer(encima),
        },
        { etiqueta: "Cancelar", estilo: "cancelar", alElegir: alCancelar },
      ]}
    />
  );
}
