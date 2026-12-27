"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, GrupoOpciones, type OpcionGrupo } from "@/componentes/ui";
import { declararPersonal } from "./acciones";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { dejarPestana } from "@/lib/navegacion/pestana";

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

  /**
   * Si cambió el nombre (el servidor contesta con una redirección), lo del anterior se borra y se
   * empieza con carga completa. Si la respuesta no llega, lo borra la pantalla que sigue (pestana.ts).
   */
  async function declarar(personalId: string) {
    try {
      return await declararPersonal(personalId);
    } catch (e) {
      try {
        unstable_rethrow(e);
      } catch {
        if (actual && personalId !== actual) dejarPestana("/inicio");
      }
      throw e;
    }
  }

  function guardar(personalId: string) {
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Elegir tu nombre",
        accion: declarar,
        args: () => [personalId],
        repetible: false,
      },
      (resultado) => {
        if (resultado?.error) setError(resultado.error);
      },
    );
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
