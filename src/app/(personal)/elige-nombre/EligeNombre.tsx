"use client";

import { useState, useTransition } from "react";
import { Aviso, Boton, GrupoOpciones, type OpcionGrupo } from "@/componentes/ui";
import { declararPersonal } from "./acciones";

/**
 * Un toque sobre el nombre lo guarda y avanza. Con teclado (flechas) se elige y se
 * confirma con el botón.
 */
export function EligeNombre({
  opciones,
  actual,
}: {
  opciones: OpcionGrupo[];
  actual: string | null;
}) {
  const [elegido, setElegido] = useState<string | null>(actual);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  function guardar(personalId: string) {
    setError(null);
    iniciar(async () => {
      const resultado = await declararPersonal(personalId);
      if (resultado?.error) setError(resultado.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <GrupoOpciones
        etiqueta="¿Quién eres?"
        ayuda="Elige tu nombre. Este dispositivo lo recordará."
        opciones={opciones}
        valor={elegido}
        alCambiar={setElegido}
        alElegirConToque={guardar}
      />
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <Boton
        ancho="completo"
        tamano="grande"
        disabled={!elegido}
        cargando={guardando}
        textoCargando="Guardando…"
        onClick={() => elegido && guardar(elegido)}
      >
        Continuar
      </Boton>
    </div>
  );
}
