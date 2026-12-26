"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Alerta } from "@/componentes/ui";
import { alPreguntarAntesDeSalir } from "@/lib/navegacion/antes-de-salir";
import { alSoltarOcupacion, ocupacionesEnCurso } from "@/lib/navegacion/momento-seguro";
import { useSubidas } from "./subidas";

const hayAlgo = () => ocupacionesEnCurso().subida > 0;
const nada = () => false;

/** «Hay fotos subiendo»: la pregunta de antes-de-salir.ts, en toda la app. */
export function AntesDeSalir() {
  // Se envuelve: React llamaría a una función suelta como si calculara el estado.
  const [pendiente, setPendiente] = useState<{ salir: () => void } | null>(null);
  const falta = useSyncExternalStore(alSoltarOcupacion, hayAlgo, nada);
  const fotos = useSubidas().length > 0;
  useEffect(() => alPreguntarAntesDeSalir((salir) => setPendiente({ salir })), []);
  const cerrar = () => setPendiente(null);
  return (
    <Alerta
      abierto={pendiente !== null}
      alCerrar={cerrar}
      titulo={
        !falta ? "Ya se guardó todo" : fotos ? "Hay fotos subiendo" : "Hay algo sin guardar aún"
      }
      mensaje={falta ? "Si sales ahora, se pierde lo que no terminó de guardarse." : undefined}
      acciones={[
        { etiqueta: falta ? "Esperar" : "Cancelar", estilo: "cancelar", alElegir: cerrar },
        {
          etiqueta: "Salir",
          estilo: falta ? "destructiva" : "normal",
          alElegir: () => {
            cerrar();
            pendiente?.salir();
          },
        },
      ]}
    />
  );
}
