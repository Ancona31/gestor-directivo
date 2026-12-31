"use client";

import { Aviso, Boton } from "@/componentes/ui";
import type { NoSePudoFallido } from "./cola-de-no-se-pudo";
import { noSePudo } from "./en-camino";

/** «No se guardó tu «No se pudo» de la 301», con su motivo, en cualquier pantalla (AvisosDeGuardado.tsx). */
export function AvisoNoSePudo({ x }: { x: NoSePudoFallido }) {
  const abierto = x.abiertos.length > 0;
  const quitar = () => noSePudo.descartar(x.id);
  return (
    <Aviso
      tono="atencion"
      anunciar="urgente"
      titulo={`No se guardó tu «No se pudo» de ${x.de}`}
      accion={
        abierto ? (
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="tintado"
              tamano="compacto"
              cargando={x.enviando}
              onClick={() => noSePudo.reintentar(x.id)}
            >
              Reintentar
            </Boton>
            <Boton variante="plano" tamano="compacto" disabled={x.enviando} onClick={quitar}>
              Descartar
            </Boton>
          </div>
        ) : (
          <Boton variante="tintado" tamano="compacto" onClick={quitar}>
            Entendido
          </Boton>
        )
      }
    >
      <span className="block wrap-anywhere text-texto">{x.motivo}</span>
      {x.razon}
    </Aviso>
  );
}
