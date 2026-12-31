"use client";

import { useCallback, useEffect, useState } from "react";
import { Boton, Esqueleto } from "@/componentes/ui";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { PedidoMaterial } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { MaterialDe, type SoloLectura } from "./MaterialDe";
import type { ParaQuien } from "./PanelConVale";
import { useNoRequiere } from "./useNoRequiere";
import { useReleerPantalla } from "./useReleerPantalla";
import { leerAparte } from "@/lib/navegacion/fila";

const claveDe = (d: DestinoMaterial) => ("cirugiaId" in d ? d.cirugiaId : d.estanciaId);

/** Lee el pedido al abrir la ficha y cada vez que cambia `marca` (la pantalla se leyó de nuevo). */
export function usePedido(destino: DestinoMaterial | null, marca = "") {
  const [pedido, setPedido] = useState<PedidoMaterial | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const clave = destino ? claveDe(destino) : null;
  const deEstancia = !!destino && "estanciaId" in destino;
  useEffect(() => {
    if (!clave) return;
    let vivo = true;
    void leerAparte("pedidoDeMaterial", deEstancia ? { estanciaId: clave } : { cirugiaId: clave })
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!vivo) return;
        setError(r.ok ? null : r.error);
        if (r.ok) setPedido(r.valor);
      });
    return () => {
      vivo = false;
    };
  }, [clave, deEstancia, marca, vez]);
  const releer = useCallback(() => setVez((n) => n + 1), []);
  return { pedido, error, releer };
}

/** `MaterialDe` para una ficha que se abre en el navegador (Mi servicio): lee sola su pedido. */
export function MaterialDeFicha({
  destino,
  estanciaId,
  marca,
  soloLectura,
  alCambiar,
  ...quien
}: ParaQuien & {
  destino: DestinoMaterial;
  /** Paciente de Piso: así puede contestarse «No requiere». */
  estanciaId?: string | null;
  marca?: string;
  soloLectura?: SoloLectura;
  /** Quien la usa relee su pantalla; sin esto, la relee la ficha. */
  alCambiar?: () => void;
}) {
  const { pedido, error, releer } = usePedido(destino, marca);
  const releerPantalla = useReleerPantalla();
  const no = useNoRequiere({
    estanciaId: estanciaId ?? null,
    estado: pedido?.estado ?? null,
    paciente: quien.paciente,
    alTerminar: () => {
      releer();
      (alCambiar ?? releerPantalla)();
    },
  });
  if (!pedido)
    return error ? (
      <div className="mto">
        <p className="mto-error" role="alert">
          {error}
        </p>
        <Boton variante="gris" tamano="compacto" onClick={releer}>
          Reintentar
        </Boton>
      </div>
    ) : (
      <Esqueleto forma="bloque" className="h-16 w-full" />
    );
  return (
    <>
      <MaterialDe
        {...quien}
        destino={destino}
        pedido={pedido}
        soloLectura={soloLectura}
        alCambiar={alCambiar}
        alNoRequerir={estanciaId ? no.noRequerir : undefined}
      />
      {no.tarjeta}
      {no.error ? (
        <p className="mto-error" role="alert">
          {no.error}
        </p>
      ) : null}
    </>
  );
}
