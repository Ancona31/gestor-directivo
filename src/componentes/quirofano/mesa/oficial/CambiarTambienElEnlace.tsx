"use client";

import { enlaceDelDiaAccion } from "@/app/(personal)/quirofano/colegiada/enlace-dia-acciones";
import { Casilla } from "@/componentes/ui";
import {
  avisoDeChoque,
  ENLACE_ANTERIOR,
  type EnlaceDia,
  type EnlaceVisto,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

/** El enlace público de la colegiada, al preguntar si se quita a alguien. */
export interface EnlaceAlQuitar {
  /** El que se tiene a la vista; null: no hay. */
  enlace: EnlaceVisto | null;
  /** Aún no hay uno de siempre, pero abren los que se repartieron para una semana. */
  deSemana: boolean;
  /** No se pudo leer si hay enlace. */
  sinLeer: boolean;
  /** «Cambiar también el enlace»: sale marcada. */
  cambiar: boolean;
}

export const leerEnlace = async (): Promise<EnlaceDia | null> => {
  const r = await enlaceDelDiaAccion({ que: "colegiada", accion: "leer" }).catch(
    fallaDeAccionCallada,
  );
  return r?.ok ? r.enlace : null;
};

export async function enlaceAlQuitar(): Promise<EnlaceAlQuitar> {
  const e = await leerEnlace();
  return {
    enlace: e?.visto ?? null,
    deSemana: e?.deSemana === true,
    sinLeer: !e,
    cambiar: true,
  };
}

/** Cómo quedó, en palabras. `enlace`: lo que contestó el guardado; sin él, se mira. */
export async function comoQuedoElEnlace(
  visto: EnlaceVisto,
  enlace: EnlaceDia | null | undefined,
  zona: string,
): Promise<string> {
  const e = enlace || (await leerEnlace());
  if (e?.choque) return `Del enlace: ${avisoDeChoque(e, visto, zona)}`;
  if (!e) return "No se pudo comprobar el enlace: revísalo en Configuración › Colegiada.";
  if (e.visto?.id === visto.id) return "El enlace no cambió: hazlo en Configuración › Colegiada.";
  return e.apagado ? "El enlace cambió y sigue apagado." : "El enlace cambió: reparte el nuevo.";
}

/** Va dentro de la pregunta. */
export function CambiarTambienElEnlace({
  de,
  alCambiar,
}: {
  de: EnlaceAlQuitar | null;
  alCambiar: (cambiar: boolean) => void;
}) {
  if (de?.sinLeer)
    return " No se pudo comprobar el enlace público: si lo tiene, cámbialo en Configuración › Colegiada.";
  if (de?.deSemana)
    return " El enlace que se repartió para la semana sigue abriendo hasta que termina: para que deje de servir, cámbialo en Configuración › Colegiada.";
  return de?.enlace ? (
    <Casilla
      etiqueta="Cambiar también el enlace"
      descripcion={`${ENLACE_ANTERIOR}.`}
      className="mt-2 text-left"
      checked={de.cambiar}
      onChange={(e) => alCambiar(e.currentTarget.checked)}
    />
  ) : null;
}
