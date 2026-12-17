"use client";

import { useState } from "react";
import { Aviso } from "@/componentes/ui";
import type { SolicitudBandeja } from "@/lib/acceso/registro";
import { BandejaSolicitudes } from "../jefatura/accesos/BandejaSolicitudes";

/** La parte de la pantalla de BandejaColegiada: la misma bandeja, con las acciones del moderador. */
export function BandejaColegiadaCliente({
  solicitudes,
  generadoEn,
}: {
  solicitudes: SolicitudBandeja[];
  generadoEn: string;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3" data-bandeja-colegiada="">
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <BandejaSolicitudes
        solicitudes={solicitudes}
        servicio=""
        generadoEn={generadoEn}
        alError={setError}
        de="colegiada"
      />
    </div>
  );
}
