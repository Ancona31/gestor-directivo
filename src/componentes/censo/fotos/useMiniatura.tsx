"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { puedeTenerMiniatura } from "@/lib/dominio/censo/miniaturas";
import type { Adjunto } from "@/lib/dominio/censo";
import { crearMiniaturas, type CajaDeMiniaturas } from "./miniaturas";

/** Fuera de una ficha o una tarjeta, cada pieza guarda la suya. */
export const ContextoMiniaturas = createContext<CajaDeMiniaturas | null>(null);

/**
 * La miniatura de una foto (su lectura queda como «miniatura», no como «ver»). `falta`: no tiene (un PDF,
 * o una foto de antes, que se le hace al verla): se enseña como siempre. Sin red, ni una ni otra.
 */
export function useMiniatura(
  adjunto: Pick<Adjunto, "archivo_id" | "mime"> | null,
  activo: boolean,
): { src: string | null; falta: boolean } {
  const caja = useContext(ContextoMiniaturas);
  const id = adjunto && puedeTenerMiniatura(adjunto) ? adjunto.archivo_id : null;
  const [vista, setVista] = useState<{
    id: string;
    src: string | null;
    caja: CajaDeMiniaturas | null;
  } | null>(null);
  useEffect(() => {
    if (!activo || !id) return;
    let vigente = true;
    (caja ?? crearMiniaturas()).ver(id).then(
      (src) => vigente && setVista({ id, src, caja }),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [caja, id, activo]);
  // De esta caja: si se vació (la sesión se cerró), deja de verse.
  const mia = vista?.id === id && vista.caja === caja ? vista : null;
  return { src: mia?.src ?? null, falta: adjunto !== null && (!id || mia?.src === null) };
}
