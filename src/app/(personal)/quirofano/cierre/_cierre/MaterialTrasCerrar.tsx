"use client";

import { useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { MaterialUsadoDe } from "../../../_material/MaterialUsadoDe";

/**
 * El material usado al terminar el cierre: lo que falta, con «Completarlo». Si lo anotado no se pudo
 * guardar, la cirugía ya quedó cerrada y aquí se reintenta sin volver a escribirlo.
 */
export function MaterialTrasCerrar({
  cirugiaId,
  pedidoEscrito,
  error: inicial,
  reintentar,
  alSeguir,
}: {
  cirugiaId: string;
  pedidoEscrito?: string;
  error: string | null;
  /** Devuelve el error, o null si quedó. */
  reintentar: () => Promise<string | null>;
  /** Ya se guardó, o se dejó para después. */
  alSeguir: () => void;
}) {
  const [error, setError] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  if (!error) return <MaterialUsadoDe cirugiaId={cirugiaId} pedidoEscrito={pedidoEscrito} />;
  return (
    <Aviso tono="atencion" titulo="Falta guardar el material usado" anunciar="urgente">
      <p>La cirugía ya quedó cerrada. {error}</p>
      <span className="mt-2 flex flex-wrap gap-2">
        <Boton
          tamano="compacto"
          cargando={ocupado}
          onClick={async () => {
            setOcupado(true);
            const e = await reintentar();
            setOcupado(false);
            setError(e);
            if (!e) alSeguir();
          }}
        >
          Reintentar
        </Boton>
        <Boton
          variante="gris"
          tamano="compacto"
          disabled={ocupado}
          onClick={() => {
            setError(null);
            alSeguir();
          }}
        >
          Completarlo después
        </Boton>
      </span>
    </Aviso>
  );
}
