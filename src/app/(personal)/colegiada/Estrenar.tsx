"use client";

import { useState, useTransition } from "react";
import { Aviso, Boton, IconoRecuadro } from "@/componentes/ui";
import { nombreCorto } from "@/lib/acceso/nombres";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { estrenarColegiada } from "@/lib/servidor/colegiada";

/**
 * El jefe titular de un servicio cuyo hospital aún no tiene colegiada: la estrena en su servicio
 * (app.fn_estrenar_colegiada, 0810). Desde ese momento la modera de fábrica y puede nombrar a otros.
 */
export function Estrenar({ nombre }: { nombre: string }) {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <IconoRecuadro icono="personas" color="indigo" className="size-14! rounded-[14px]!" />
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo-1 text-balance text-texto">La colegiada</h1>
          <p className="text-subencabezado text-balance text-texto-secundario">
            Médicos y asistentes de otros servicios del hospital. Entran con su nombre y PIN por la
            misma dirección del hospital, y nunca ven Piso.
          </p>
        </div>
      </div>
      <p className="text-center text-pie text-balance text-texto-secundario">
        Tu servicio la hospeda y tú la moderas, {nombreCorto(nombre)}. Después puedes nombrar a
        otros moderadores. Hay una sola colegiada por hospital.
      </p>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <Boton
        tamano="grande"
        ancho="completo"
        cargando={ocupado}
        onClick={() =>
          iniciar(async () => {
            setError(null);
            const r = await estrenarColegiada().catch(
              siFallaLaAccion(() => ({ ok: false as const, error: noSabemosSi("se estrenó") })),
            );
            if (!r.ok) setError(r.error);
          })
        }
      >
        Estrenar la colegiada
      </Boton>
    </div>
  );
}
